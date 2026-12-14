mod hermes;
mod replay;
mod snapshot_cache;
#[cfg(desktop)]
mod bridge;

use hermes::{
    cancel_chat_run, collect_snapshot, create_kanban_task_entry, delete_kanban_task_entry,
    kill_tracked_process, open_local_directory, read_kanban_boards, read_process_output_log,
    read_session_chat_history, resolve_hermes_home, save_lab_screenshot_png,
    save_session_report_md, spawn_session_chat, stage_attachment_file, toggle_cron_job_entry,
    trigger_cron_job_entry, update_kanban_task_status_entry, ChatMessageItem, KanbanBoardSummary,
    LabSnapshot,
    SharedChatEvents,
};
use snapshot_cache::{has_active_lease, SharedSnapshotCache, SnapshotCache};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
#[cfg(desktop)]
use tauri::menu::{MenuBuilder, MenuItemBuilder};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};

struct PollerConfig {
    max_desks: Arc<AtomicUsize>,
    active_chat_pids: Arc<Mutex<HashMap<String, u32>>>,
    #[allow(dead_code)]
    chat_events: SharedChatEvents,
    bridge_token: Arc<Mutex<Option<String>>>,
    snapshot_cache: SharedSnapshotCache,
}

fn bridge_token_file() -> PathBuf {
    resolve_hermes_home().join("cache").join("labs-bridge-token.txt")
}

fn load_initial_bridge_token() -> Option<String> {
    if let Some(env_tok) = crate::bridge::env_var("BRIDGE_TOKEN") {
        let trimmed = env_tok.trim().to_string();
        if !trimmed.is_empty() {
            return Some(trimmed);
        }
    }
    fs::read_to_string(bridge_token_file())
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

#[tauri::command]
fn get_lab_snapshot(state: State<PollerConfig>, max_desks: Option<usize>) -> LabSnapshot {
    if let Some(m) = max_desks {
        state.max_desks.store(m.clamp(4, 24), Ordering::Relaxed);
    }
    // Serve the shared cache (fresh to <1 active tick) instead of a full
    // fs+SQLite rescan per call. Cold-start fallback collects once.
    if let Some(cached) = state.snapshot_cache.snapshot_clone() {
        return cached;
    }
    let limit = max_desks.unwrap_or_else(|| state.max_desks.load(Ordering::Relaxed));
    collect_snapshot(limit)
}

/// Per-minute activity (sparkline) + markers + session spans for `hours`
/// (default 24, clamped 1..=72). See `docs/replay-24h.md`.
#[tauri::command]
fn get_lab_timeline(hours: Option<f64>) -> replay::LabTimeline {
    replay::get_lab_timeline(hours)
}

/// Snapshot rebuilt as of `at` (unix secs). `host_metrics` is null: nothing
/// was measured in the past, and the contract forbids inventing it.
#[tauri::command]
fn get_lab_snapshot_at(at: f64, max_desks: Option<usize>) -> serde_json::Value {
    replay::get_lab_snapshot_at(at, max_desks)
}

#[tauri::command]
fn set_max_desks(state: State<PollerConfig>, max_desks: usize) {
    state
        .max_desks
        .store(max_desks.clamp(4, 24), Ordering::Relaxed);
}

#[tauri::command]
fn get_bridge_token(state: State<PollerConfig>) -> String {
    state
        .bridge_token
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn set_bridge_token(state: State<PollerConfig>, token: String) -> Result<(), String> {
    let clean = token.trim().to_string();
    let path = bridge_token_file();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if clean.is_empty() {
        let _ = fs::remove_file(&path);
    } else {
        fs::write(&path, &clean).map_err(|e| format!("Failed to persist token: {}", e))?;
    }
    if let Ok(mut guard) = state.bridge_token.lock() {
        *guard = if clean.is_empty() { None } else { Some(clean) };
    }
    Ok(())
}

#[tauri::command]
fn read_process_log(session_id: String) -> Result<String, String> {
    read_process_output_log(&session_id)
}

#[tauri::command]
fn open_directory(path: String) -> Result<(), String> {
    open_local_directory(&path)
}

#[tauri::command]
fn kill_process(pid: u32) -> Result<(), String> {
    kill_tracked_process(pid)
}

#[tauri::command]
fn get_session_messages(session_id: String) -> Result<Vec<ChatMessageItem>, String> {
    read_session_chat_history(&session_id)
}

#[tauri::command]
fn stage_chat_attachment(file_name: String, bytes: Vec<u8>) -> Result<String, String> {
    stage_attachment_file(&file_name, &bytes)
}

#[tauri::command]
fn send_session_chat(
    app: AppHandle,
    state: State<PollerConfig>,
    session_id: Option<String>,
    prompt: String,
    attachment_paths: Vec<String>,
    model: Option<String>,
    cwd: Option<String>,
) -> Result<String, String> {
    spawn_session_chat(
        app,
        Arc::clone(&state.active_chat_pids),
        session_id,
        prompt,
        attachment_paths,
        model,
        cwd,
    )
}

#[tauri::command]
fn cancel_session_chat(state: State<PollerConfig>, run_id: String) -> Result<(), String> {
    cancel_chat_run(&state.active_chat_pids, &run_id)
}

#[tauri::command]
fn create_kanban_task(title: String, body: String, priority: i64) -> Result<String, String> {
    create_kanban_task_entry(&title, &body, priority)
}

#[tauri::command]
fn update_kanban_status(id: String, status: String) -> Result<(), String> {
    update_kanban_task_status_entry(&id, &status)
}

#[tauri::command]
fn delete_kanban_task(id: String) -> Result<(), String> {
    delete_kanban_task_entry(&id)
}

/// On-demand board listing for the board dialog (kept out of the snapshot tick).
#[tauri::command]
fn get_kanban_boards() -> Vec<KanbanBoardSummary> {
    read_kanban_boards()
}

#[tauri::command]
fn trigger_cron_job(id: String) -> Result<String, String> {
    trigger_cron_job_entry(&id)
}

#[tauri::command]
fn toggle_cron_job(id: String, enabled: bool) -> Result<(), String> {
    toggle_cron_job_entry(&id, enabled)
}

#[tauri::command]
fn save_lab_screenshot(bytes: Vec<u8>) -> Result<String, String> {
    save_lab_screenshot_png(&bytes)
}

#[tauri::command]
fn save_session_report(file_name: String, content: String) -> Result<String, String> {
    save_session_report_md(&file_name, &content)
}

#[cfg(desktop)]
fn show_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

#[cfg(desktop)]
fn setup_system_tray(app: &AppHandle) -> tauri::Result<()> {
    let show_item = MenuItemBuilder::with_id("show", "Show Hermes Office 3D").build(app)?;
    let hide_item = MenuItemBuilder::with_id("hide", "Hide to Tray").build(app)?;
    let quit_item = MenuItemBuilder::with_id("quit", "Quit").build(app)?;
    let menu = MenuBuilder::new(app)
        .items(&[&show_item, &hide_item, &quit_item])
        .build()?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("Hermes Office 3D")
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => show_main_window(app),
            "hide" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    let _ = builder.build(app)?;
    Ok(())
}

/// Single telemetry producer: the ONLY thread that calls `collect_snapshot()`.
/// Emits `lab-snapshot` only when the cheap fingerprint changes; cadence is
/// 400ms while any lease/work is active, 1000ms when idle. Sleep is anchored
/// to the tick start so a slow scan doesn't drift the schedule. When the main
/// window is hidden (tray-only) and no SSE client is attached, the cache still
/// refreshes but no WebView2 emit happens.
fn start_telemetry_poller(
    app: AppHandle,
    max_desks: Arc<AtomicUsize>,
    cache: SharedSnapshotCache,
) {
    // Seed synchronously so HTTP/SSE/commands have data from boot.
    let seed = collect_snapshot(max_desks.load(Ordering::Relaxed));
    cache.seed(seed);
    if let Some(first) = cache.snapshot_clone() {
        let _ = app.emit("lab-snapshot", &first);
    }
    thread::spawn(move || loop {
        let tick = Instant::now();
        let limit = max_desks.load(Ordering::Relaxed);
        let snapshot = collect_snapshot(limit);
        let active = has_active_lease(&snapshot);
        let (changed, _fp) = cache.update(snapshot);

        if changed {
            // Tray tooltip follows the same change signal (no extra scan).
            #[cfg(desktop)]
            if let Some(tray) = app.tray_by_id("main-tray") {
                if let Some(cur) = cache.snapshot_clone() {
                    let active_n = cur
                        .agents
                        .iter()
                        .filter(|a| {
                            matches!(a.status.as_str(), "thinking" | "tool_use" | "working")
                        })
                        .count();
                    let err_cnt = cur.agents.iter().filter(|a| a.has_error).count();
                    let tip = format!("Hermes Office 3D — {} active · {} err", active_n, err_cnt);
                    let _ = tray.set_tooltip(Some(&tip));
                }
            }

            let window_visible: bool = {
                #[cfg(desktop)]
                {
                    app.get_webview_window("main")
                        .map(|w| w.is_visible().unwrap_or(true))
                        .unwrap_or(true)
                }
                #[cfg(not(desktop))]
                {
                    true
                }
            };
            let sse_attached = cache.sse_clients.load(Ordering::Relaxed) > 0;
            if window_visible || sse_attached {
                if let Some(cur) = cache.snapshot_clone() {
                    let _ = app.emit("lab-snapshot", &cur);
                }
            }
        }

        // Adaptive cadence anchored to tick start (no drift when busy).
        let cadence = if active {
            Duration::from_millis(400)
        } else {
            Duration::from_millis(1000)
        };
        let elapsed = tick.elapsed();
        if elapsed < cadence {
            thread::sleep(cadence - elapsed);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let max_desks = Arc::new(AtomicUsize::new(12));
    let active_chat_pids = Arc::new(Mutex::new(HashMap::new()));
    let chat_events: SharedChatEvents = Arc::new(Mutex::new(HashMap::new()));
    let bridge_token = Arc::new(Mutex::new(load_initial_bridge_token()));
    let snapshot_cache: SharedSnapshotCache = Arc::new(SnapshotCache::new());
    let poller_desks = Arc::clone(&max_desks);
    let poller_cache = Arc::clone(&snapshot_cache);

    #[cfg(desktop)]
    let bridge_state = bridge::BridgeState {
        max_desks: Arc::clone(&max_desks),
        active_chat_pids: Arc::clone(&active_chat_pids),
        chat_events: Arc::clone(&chat_events),
        auth_token: Arc::clone(&bridge_token),
        snapshot_cache: Arc::clone(&snapshot_cache),
    };

    let mut builder = tauri::Builder::default();

    // One instance only: relaunching the exe while it sits in the tray brings the
    // existing window back instead of spawning a second office + tray icon.
    // (Must be the first plugin registered.)
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }));
    }

    builder
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        // Closing the window must not kill the app: it keeps living in the
        // system tray (mini-tray mode). Quitting goes through tray -> Quit.
        .on_window_event(|window, event| {
            #[cfg(desktop)]
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
            #[cfg(not(desktop))]
            {
                // Mobile: default behaviour (closing the app window quits).
                let _ = (window, event);
            }
        })
        .manage(PollerConfig {
            max_desks,
            active_chat_pids,
            chat_events,
            bridge_token,
            snapshot_cache,
        })
        .setup(move |app| {
            #[cfg(desktop)]
            {
                let _ = setup_system_tray(app.handle());
                bridge::start(bridge_state);
            }
            start_telemetry_poller(app.handle().clone(), poller_desks, poller_cache);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_lab_snapshot,
            get_lab_timeline,
            get_lab_snapshot_at,
            set_max_desks,
            get_bridge_token,
            set_bridge_token,
            read_process_log,
            open_directory,
            kill_process,
            get_session_messages,
            stage_chat_attachment,
            send_session_chat,
            cancel_session_chat,
            create_kanban_task,
            update_kanban_status,
            delete_kanban_task,
            get_kanban_boards,
            trigger_cron_job,
            toggle_cron_job,
            save_lab_screenshot,
            save_session_report
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
