mod hermes;

use hermes::{collect_snapshot, LabSnapshot};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[tauri::command]
fn get_lab_snapshot() -> LabSnapshot {
    collect_snapshot()
}

fn start_telemetry_poller(app: AppHandle) {
    thread::spawn(move || loop {
        let snapshot = collect_snapshot();
        let _ = app.emit("lab-snapshot", &snapshot);
        thread::sleep(Duration::from_millis(900));
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            start_telemetry_poller(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_lab_snapshot])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
