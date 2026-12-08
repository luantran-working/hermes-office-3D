mod hermes;

use hermes::{
    collect_snapshot, kill_tracked_process, open_local_directory, read_process_output_log,
    LabSnapshot,
};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

struct PollerConfig {
    max_desks: Arc<AtomicUsize>,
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

fn start_telemetry_poller(app: AppHandle, max_desks: Arc<AtomicUsize>) {
    thread::spawn(move || loop {
        let limit = max_desks.load(Ordering::Relaxed);
        let snapshot = collect_snapshot(limit);
        let _ = app.emit("lab-snapshot", &snapshot);
        thread::sleep(Duration::from_millis(900));
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let max_desks = Arc::new(AtomicUsize::new(12));
    let poller_desks = Arc::clone(&max_desks);

    tauri::Builder::default()
        .manage(PollerConfig { max_desks })
        .setup(move |app| {
            start_telemetry_poller(app.handle().clone(), poller_desks);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_lab_snapshot,
            set_max_desks,
            read_process_log,
            open_directory,
            kill_process
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
