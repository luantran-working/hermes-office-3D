mod hermes;
#[cfg(desktop)]
mod bridge;

use hermes::{
    cancel_chat_run, collect_snapshot, create_kanban_task_entry, kill_tracked_process,
    open_local_directory, read_process_output_log, read_session_chat_history,
    save_lab_screenshot_png, spawn_session_chat, stage_attachment_file, ChatMessageItem,
    LabSnapshot,
};
use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
#[cfg(desktop)]
use tauri::menu::{MenuBuilder, MenuItemBuilder};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};

struct PollerConfig {
    max_desks: Arc<AtomicUsize>,
    active_chat_pids: Arc<Mutex<HashMap<String, u32>>>,
}

#[tauri::command]
fn get_lab_snapshot(state: State<PollerConfig>, max_desks: Option<usize>) -> LabSnapshot {
    let limit = max_desks.unwrap_or_else(|| state.max_desks.load(Ordering::Relaxed));
    if let Some(m) = max_desks {
        state.max_desks.store(m.clamp(4, 24), Ordering::Relaxed);
    }
    collect_snapshot(limit)
}

#[tauri::command]
fn set_max_desks(state: State<PollerConfig>, max_desks: usize) {
    state
        .max_desks
        .store(max_desks.clamp(4, 24), Ordering::Relaxed);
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
fn save_lab_screenshot(bytes: Vec<u8>) -> Result<String, String> {
    save_lab_screenshot_png(&bytes)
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
    let show_item = MenuItemBuilder::with_id("show", "Show Hermes Labs 3D").build(app)?;
    let hide_item = MenuItemBuilder::with_id("hide", "Hide to Tray").build(app)?;
    let quit_item = MenuItemBuilder::with_id("quit", "Quit").build(app)?;
    let menu = MenuBuilder::new(app)
        .items(&[&show_item, &hide_item, &quit_item])
        .build()?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("Hermes Labs 3D")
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

fn start_telemetry_poller(app: AppHandle, max_desks: Arc<AtomicUsize>) {
    thread::spawn(move || loop {
        let limit = max_desks.load(Ordering::Relaxed);
        let snapshot = collect_snapshot(limit);

        // Update tray tooltip with live active/error counts
        #[cfg(desktop)]
        if let Some(tray) = app.tray_by_id("main-tray") {
            let active = snapshot
                .agents
                .iter()
                .filter(|a| matches!(a.status.as_str(), "thinking" | "tool_use" | "working"))
                .count();
            let err_cnt = snapshot.agents.iter().filter(|a| a.has_error).count();
            let tip = format!(
                "Hermes Labs 3D — {} active · {} err",
                active, err_cnt
            );
            let _ = tray.set_tooltip(Some(&tip));
        }

        let _ = app.emit("lab-snapshot", &snapshot);
        thread::sleep(Duration::from_millis(400));
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let max_desks = Arc::new(AtomicUsize::new(12));
    let active_chat_pids = Arc::new(Mutex::new(HashMap::new()));
    let poller_desks = Arc::clone(&max_desks);
    #[cfg(desktop)]
    let bridge_desks = Arc::clone(&max_desks);

    tauri::Builder::default()
        .manage(PollerConfig {
            max_desks,
            active_chat_pids,
        })
        .setup(move |app| {
            #[cfg(desktop)]
            {
                let _ = setup_system_tray(app.handle());
                bridge::start(bridge_desks);
            }
            start_telemetry_poller(app.handle().clone(), poller_desks);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_lab_snapshot,
            set_max_desks,
            read_process_log,
            open_directory,
            kill_process,
            get_session_messages,
            stage_chat_attachment,
            send_session_chat,
            cancel_session_chat,
            create_kanban_task,
            save_lab_screenshot
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
