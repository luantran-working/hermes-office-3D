mod hermes;

use hermes::{
    cancel_chat_run, collect_snapshot, kill_tracked_process, open_local_directory,
    read_process_output_log, read_session_chat_history, spawn_session_chat,
    stage_attachment_file, ChatMessageItem, LabSnapshot,
};
use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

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
) -> Result<String, String> {
    spawn_session_chat(
        app,
        Arc::clone(&state.active_chat_pids),
        session_id,
        prompt,
        attachment_paths,
    )
}

#[tauri::command]
fn cancel_session_chat(state: State<PollerConfig>, run_id: String) -> Result<(), String> {
    cancel_chat_run(&state.active_chat_pids, &run_id)
}

fn start_telemetry_poller(app: AppHandle, max_desks: Arc<AtomicUsize>) {
    thread::spawn(move || loop {
        let limit = max_desks.load(Ordering::Relaxed);
        let snapshot = collect_snapshot(limit);
        let _ = app.emit("lab-snapshot", &snapshot);
        thread::sleep(Duration::from_millis(400));
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let max_desks = Arc::new(AtomicUsize::new(12));
    let active_chat_pids = Arc::new(Mutex::new(HashMap::new()));
    let poller_desks = Arc::clone(&max_desks);

    tauri::Builder::default()
        .manage(PollerConfig {
            max_desks,
            active_chat_pids,
        })
        .setup(move |app| {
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
            cancel_session_chat
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
