//! Local HTTP/SSE telemetry & remote-control bridge so web/mobile clients
//! over Tailscale can inspect Hermes Office 3D and optionally send chat/tasks.
//!
//! Endpoints:
//!   GET  /api/health                  -> {"ok":true,"version":"...","auth_required":bool,"remote_control":true}
//!   GET  /api/snapshot                -> LabSnapshot JSON
//!   GET  /api/snapshot?at=<unix>      -> LabSnapshot rebuilt as of `at` (replay)
//!   GET  /api/timeline?hours=24       -> LabTimeline JSON (per-minute replay data)
//!   GET  /api/stream                  -> SSE stream of LabSnapshot JSON
//!   GET  /api/chat/history?session_id=
//!   GET  /api/chat/events?run_id=&since=
//!   POST /api/chat/upload             -> {"path": "..."}
//!   POST /api/chat/send               -> {"run_id": "..."}
//!   POST /api/chat/cancel
//!   GET  /api/process/log?session_id=
//!   POST /api/process/kill
//!   POST /api/kanban/create           -> {"id": "..."}
//!   POST /api/kanban/status
//!   POST /api/kanban/delete
//!   GET  /api/kanban/boards            -> KanbanBoardSummary[] JSON (read-only)
//!   POST /api/cron/run
//!   POST /api/cron/toggle
//!   POST /api/max_desks

use crate::hermes::{
    cancel_chat_run, collect_snapshot, create_kanban_task_entry, delete_kanban_task_entry,
    kill_tracked_process, read_kanban_boards, read_process_output_log, read_session_chat_history,
    spawn_session_chat_with_store, stage_attachment_file, toggle_cron_job_entry,
    trigger_cron_job_entry, update_kanban_task_status_entry, SharedChatEvents,
};
use crate::snapshot_cache::SharedSnapshotCache;
use serde::Deserialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

const DEFAULT_PORT: u16 = 4789;
const STREAM_POLL_MS: u64 = 250;
const STREAM_HEARTBEAT_MS: u64 = 15_000;
const MAX_BODY_BYTES: usize = 8 * 1024 * 1024; // 8 MB max upload payload

#[derive(Clone)]
pub struct BridgeState {
    pub max_desks: Arc<AtomicUsize>,
    pub active_chat_pids: Arc<Mutex<HashMap<String, u32>>>,
    pub chat_events: SharedChatEvents,
    pub auth_token: Arc<Mutex<Option<String>>>,
    pub snapshot_cache: SharedSnapshotCache,
}

/// Read an app env var (`HERMES_OFFICE_3D_<suffix>`), falling back to the
/// legacy `HERMES_LABS_<suffix>` name so existing setups keep working.
pub fn env_var(suffix: &str) -> Option<String> {
    std::env::var(format!("HERMES_OFFICE_3D_{}", suffix))
        .ok()
        .or_else(|| std::env::var(format!("HERMES_LABS_{}", suffix)).ok())
}

pub fn start(state: BridgeState) {
    let port = env_var("BRIDGE_PORT")
        .and_then(|v| v.trim().parse::<u16>().ok())
        .unwrap_or(DEFAULT_PORT);

    if port == 0 {
        println!("[bridge] disabled (HERMES_OFFICE_3D_BRIDGE_PORT=0)");
        return;
    }

    let host = env_var("BRIDGE_HOST").unwrap_or_else(|| "127.0.0.1".to_string());
    let addr = format!("{}:{}", host, port);

    thread::spawn(move || {
        let listener = match TcpListener::bind(&addr) {
            Ok(listener) => listener,
            Err(err) => {
                eprintln!("[bridge] cannot bind http://{}/ — {}", addr, err);
                return;
            }
        };
        println!(
            "[bridge] telemetry & remote control available at http://{}/api/snapshot",
            addr
        );

        for incoming in listener.incoming() {
            match incoming {
                Ok(stream) => {
                    let st = state.clone();
                    thread::spawn(move || handle_connection(stream, st));
                }
                Err(err) => eprintln!("[bridge] accept error: {}", err),
            }
        }
    });
}

fn cors_headers() -> &'static str {
    "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, Authorization, X-Hermes-Token\r\n"
}

fn parse_query_param(target: &str, key: &str) -> Option<String> {
    let (_, query) = target.split_once('?')?;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(url_decode(v));
            }
        }
    }
    None
}

fn url_decode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'+' {
            out.push(' ');
            i += 1;
        } else if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex_str, 16) {
                    out.push(val as char);
                    i += 3;
                    continue;
                }
            }
            out.push('%');
            i += 1;
        } else {
            out.push(bytes[i] as char);
            i += 1;
        }
    }
    out
}

struct HttpRequest {
    method: String,
    target: String,
    path: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_http_request(stream: &mut TcpStream) -> Option<HttpRequest> {
    let mut buf = Vec::with_capacity(8192);
    let mut chunk = [0u8; 4096];
    let header_end;

    loop {
        let n = stream.read(&mut chunk).ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&chunk[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 64 * 1024 {
            return None;
        }
    }

    let head_str = String::from_utf8_lossy(&buf[..header_end]);
    let mut lines = head_str.lines();
    let req_line = lines.next()?;
    let mut parts = req_line.split_whitespace();
    let method = parts.next()?.to_string();
    let target = parts.next()?.to_string();
    let path = target.split('?').next().unwrap_or("/").to_string();

    let mut headers = HashMap::new();
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }

    let content_len = headers
        .get("content-length")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(0)
        .min(MAX_BODY_BYTES);

    let mut body = buf[header_end..].to_vec();
    while body.len() < content_len {
        let n = stream.read(&mut chunk).ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..n]);
        if body.len() >= MAX_BODY_BYTES {
            break;
        }
    }
    body.truncate(content_len);

    Some(HttpRequest {
        method,
        target,
        path,
        headers,
        body,
    })
}

fn is_authorized(req: &HttpRequest, state: &BridgeState) -> bool {
    let expected = state
        .auth_token
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .filter(|t| !t.trim().is_empty());

    let Some(expected) = expected else {
        return true;
    };

    if let Some(tok) = req.headers.get("x-hermes-token") {
        if tok.trim() == expected.trim() {
            return true;
        }
    }
    if let Some(auth) = req.headers.get("authorization") {
        if let Some(bearer) = auth.strip_prefix("Bearer ").or_else(|| auth.strip_prefix("bearer "))
        {
            if bearer.trim() == expected.trim() {
                return true;
            }
        }
    }
    false
}

#[derive(Deserialize)]
struct ChatSendPayload {
    session_id: Option<String>,
    prompt: String,
    #[serde(default)]
    attachment_paths: Vec<String>,
    model: Option<String>,
    cwd: Option<String>,
}

#[derive(Deserialize)]
struct ChatUploadPayload {
    file_name: String,
    bytes: Vec<u8>,
}

#[derive(Deserialize)]
struct CancelChatPayload {
    run_id: String,
}

#[derive(Deserialize)]
struct KanbanCreatePayload {
    title: String,
    #[serde(default)]
    body: String,
    #[serde(default = "default_prio")]
    priority: i64,
}
fn default_prio() -> i64 {
    1
}

#[derive(Deserialize)]
struct KanbanStatusPayload {
    id: String,
    status: String,
}

#[derive(Deserialize)]
struct IdPayload {
    id: String,
}

#[derive(Deserialize)]
struct CronTogglePayload {
    id: String,
    enabled: bool,
}

#[derive(Deserialize)]
struct KillPidPayload {
    pid: u32,
}

#[derive(Deserialize)]
struct MaxDesksPayload {
    max_desks: usize,
}

fn write_json_ok<T: serde::Serialize>(stream: &mut TcpStream, val: &T) {
    match serde_json::to_string(val) {
        Ok(body) => {
            let _ = write_body(stream, "200 OK", "application/json", &body);
        }
        Err(err) => write_json_err(stream, "500 Internal Server Error", &err.to_string()),
    }
}

fn write_json_err(stream: &mut TcpStream, status: &str, msg: &str) {
    let payload = serde_json::json!({ "error": msg });
    let _ = write_body(stream, status, "application/json", &payload.to_string());
}

fn handle_connection(mut stream: TcpStream, state: BridgeState) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(12)));

    let Some(req) = read_http_request(&mut stream) else {
        return;
    };

    if req.method == "OPTIONS" {
        let _ = write_head(&mut stream, "204 No Content", "text/plain", 0);
        let _ = stream.flush();
        return;
    }

    match req.path.as_str() {
        "/api/health" | "/health" => {
            let auth_required = state
                .auth_token
                .lock()
                .ok()
                .and_then(|g| g.as_ref().map(|s| !s.trim().is_empty()))
                .unwrap_or(false);
            let payload = serde_json::json!({
                "ok": true,
                "version": env!("CARGO_PKG_VERSION"),
                "desks": state.max_desks.load(Ordering::Relaxed),
                "auth_required": auth_required,
                "remote_control": true,
                "snapshot_collects": state.snapshot_cache.collects(),
                "sse_clients": state.snapshot_cache.sse_clients.load(Ordering::Relaxed),
            });
            write_json_ok(&mut stream, &payload);
        }
        "/api/snapshot" | "/snapshot" => {
            // `?at=` switches to replay: the snapshot is rebuilt as of that
            // unix timestamp instead of served from the live cache. A missing
            // or unparsable `at` keeps the live behaviour untouched.
            let replay_at = parse_query_param(&req.target, "at")
                .and_then(|raw| raw.trim().parse::<f64>().ok())
                .filter(|at| at.is_finite());
            if let Some(at) = replay_at {
                let max = state.max_desks.load(Ordering::Relaxed);
                let value = crate::replay::lab_snapshot_at_json(at, Some(max));
                write_json_ok(&mut stream, &value);
                return;
            }
            // Serve the shared cache — no fs/SQLite rescan per request.
            // Cold-start race (empty cache) falls back to one direct collect.
            let body = state.snapshot_cache.snapshot_json();
            if body.is_empty() {
                let snapshot = collect_snapshot(state.max_desks.load(Ordering::Relaxed));
                write_json_ok(&mut stream, &snapshot);
            } else {
                let _ = write_raw(&mut stream, "200 OK", "application/json", &body);
            }
        }
        "/api/timeline" | "/timeline" => {
            // A bad or absent `hours` falls back to the 24h default instead of
            // an error: the sparkline must always render.
            let hours = parse_query_param(&req.target, "hours")
                .and_then(|raw| raw.trim().parse::<f64>().ok())
                .filter(|h| h.is_finite());
            write_json_ok(&mut stream, &crate::replay::get_lab_timeline(hours));
        }
        "/api/stream" | "/stream" => stream_events(stream, state.snapshot_cache),
        "/api/chat/history" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            let sid = parse_query_param(&req.target, "session_id").unwrap_or_default();
            match read_session_chat_history(&sid) {
                Ok(msgs) => write_json_ok(&mut stream, &msgs),
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
            }
        }
        "/api/chat/events" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            let run_id = parse_query_param(&req.target, "run_id").unwrap_or_default();
            let since = parse_query_param(&req.target, "since")
                .and_then(|s| s.parse::<usize>().ok())
                .unwrap_or(0);
            let events = state
                .chat_events
                .lock()
                .ok()
                .and_then(|m| m.get(&run_id).cloned())
                .unwrap_or_default();
            let slice = if since < events.len() {
                events[since..].to_vec()
            } else {
                Vec::new()
            };
            let done = slice
                .iter()
                .any(|e| matches!(e.event_type.as_str(), "result" | "error" | "done"))
                || state
                    .active_chat_pids
                    .lock()
                    .map(|p| !p.contains_key(&run_id))
                    .unwrap_or(false);
            let payload = serde_json::json!({
                "events": slice,
                "next_index": events.len(),
                "done": done,
            });
            write_json_ok(&mut stream, &payload);
        }
        "/api/chat/upload" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<ChatUploadPayload>(&req.body) {
                Ok(p) => match stage_attachment_file(&p.file_name, &p.bytes) {
                    Ok(path) => write_json_ok(&mut stream, &serde_json::json!({ "path": path })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/chat/send" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<ChatSendPayload>(&req.body) {
                Ok(p) => match spawn_session_chat_with_store(
                    None,
                    Some(Arc::clone(&state.chat_events)),
                    Arc::clone(&state.active_chat_pids),
                    p.session_id,
                    p.prompt,
                    p.attachment_paths,
                    p.model,
                    p.cwd,
                ) {
                    Ok(run_id) => write_json_ok(&mut stream, &serde_json::json!({ "run_id": run_id })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/chat/cancel" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<CancelChatPayload>(&req.body) {
                Ok(p) => match cancel_chat_run(&state.active_chat_pids, &p.run_id) {
                    Ok(()) => write_json_ok(&mut stream, &serde_json::json!({ "ok": true })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/process/log" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            let sid = parse_query_param(&req.target, "session_id").unwrap_or_default();
            match read_process_output_log(&sid) {
                Ok(content) => write_json_ok(&mut stream, &serde_json::json!({ "content": content })),
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
            }
        }
        "/api/process/kill" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<KillPidPayload>(&req.body) {
                Ok(p) => match kill_tracked_process(p.pid) {
                    Ok(()) => write_json_ok(&mut stream, &serde_json::json!({ "ok": true })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/kanban/create" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<KanbanCreatePayload>(&req.body) {
                Ok(p) => match create_kanban_task_entry(&p.title, &p.body, p.priority) {
                    Ok(id) => write_json_ok(&mut stream, &serde_json::json!({ "id": id })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/kanban/status" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<KanbanStatusPayload>(&req.body) {
                Ok(p) => match update_kanban_task_status_entry(&p.id, &p.status) {
                    Ok(()) => write_json_ok(&mut stream, &serde_json::json!({ "ok": true })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/kanban/delete" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<IdPayload>(&req.body) {
                Ok(p) => match delete_kanban_task_entry(&p.id) {
                    Ok(()) => write_json_ok(&mut stream, &serde_json::json!({ "ok": true })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/kanban/boards" if req.method == "GET" => {
            write_json_ok(&mut stream, &read_kanban_boards());
        }
        "/api/cron/run" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<IdPayload>(&req.body) {
                Ok(p) => match trigger_cron_job_entry(&p.id) {
                    Ok(msg) => write_json_ok(&mut stream, &serde_json::json!({ "message": msg })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/cron/toggle" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<CronTogglePayload>(&req.body) {
                Ok(p) => match toggle_cron_job_entry(&p.id, p.enabled) {
                    Ok(()) => write_json_ok(&mut stream, &serde_json::json!({ "ok": true })),
                    Err(err) => write_json_err(&mut stream, "400 Bad Request", &err),
                },
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/api/max_desks" if req.method == "POST" => {
            if !is_authorized(&req, &state) {
                write_json_err(&mut stream, "401 Unauthorized", "Invalid or missing bridge token");
                return;
            }
            match serde_json::from_slice::<MaxDesksPayload>(&req.body) {
                Ok(p) => {
                    state
                        .max_desks
                        .store(p.max_desks.clamp(4, 24), Ordering::Relaxed);
                    write_json_ok(&mut stream, &serde_json::json!({ "ok": true }));
                }
                Err(err) => write_json_err(&mut stream, "400 Bad Request", &err.to_string()),
            }
        }
        "/" => {
            let payload = serde_json::json!({
                "service": "hermes-office-3d-bridge",
                "remote_control": true,
                "endpoints": [
                    "/api/health",
                    "/api/snapshot",
                    "/api/timeline",
                    "/api/stream",
                    "/api/chat/history",
                    "/api/chat/send",
                    "/api/chat/events",
                    "/api/chat/cancel",
                    "/api/chat/upload",
                    "/api/kanban/create",
                    "/api/kanban/status",
                    "/api/kanban/delete",
                    "/api/kanban/boards",
                    "/api/cron/run",
                    "/api/cron/toggle",
                    "/api/process/log",
                    "/api/process/kill"
                ]
            });
            write_json_ok(&mut stream, &payload);
        }
        _ => {
            let _ = write_body(&mut stream, "404 Not Found", "text/plain", "not found");
        }
    }
}

fn write_head(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    len: usize,
) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\n{}Connection: close\r\n\r\n",
        status,
        content_type,
        len,
        cors_headers()
    );
    stream.write_all(head.as_bytes())
}

fn write_body(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    body: &str,
) -> std::io::Result<()> {
    write_head(stream, status, content_type, body.len())?;
    stream.write_all(body.as_bytes())?;
    stream.flush()
}

/// Write a pre-serialized body (shared snapshot cache) without re-serializing.
fn write_raw(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    body: &str,
) -> std::io::Result<()> {
    write_body(stream, status, content_type, body)
}

/// Guard that tracks live SSE connections for tray-only emit gating.
struct SseGuard {
    cache: SharedSnapshotCache,
}

impl SseGuard {
    fn new(cache: &SharedSnapshotCache) -> Self {
        cache.sse_clients.fetch_add(1, Ordering::Relaxed);
        Self {
            cache: Arc::clone(cache),
        }
    }
}

impl Drop for SseGuard {
    fn drop(&mut self) {
        self.cache.sse_clients.fetch_sub(1, Ordering::Relaxed);
    }
}

fn stream_events(mut stream: TcpStream, cache: SharedSnapshotCache) {
    let _guard = SseGuard::new(&cache);
    let head = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nX-Accel-Buffering: no\r\n{}Connection: keep-alive\r\n\r\n",
        cors_headers()
    );
    if stream.write_all(head.as_bytes()).is_err() || stream.flush().is_err() {
        return;
    }

    if stream.write_all(b": connected\n\n").is_err() || stream.flush().is_err() {
        return;
    }

    // Wait briefly for the boot seed, then send the current snapshot once.
    let mut waited = 0u64;
    let mut body = cache.snapshot_json();
    while body.is_empty() && waited < 5_000 {
        thread::sleep(Duration::from_millis(100));
        waited += 100;
        body = cache.snapshot_json();
    }
    let mut last_fp = cache.fingerprint();
    if !body.is_empty() {
        let frame = format!("data: {}\n\n", body);
        if stream.write_all(frame.as_bytes()).is_err() || stream.flush().is_err() {
            return;
        }
    }

    // Change-only relay: the single producer in lib.rs owns collect_snapshot();
    // this loop only re-sends when the cache fingerprint moves, plus a
    // periodic SSE comment to keep intermediaries from closing idle streams.
    let mut since_heartbeat = 0u64;
    loop {
        thread::sleep(Duration::from_millis(STREAM_POLL_MS));
        since_heartbeat += STREAM_POLL_MS;
        let fp = cache.fingerprint();
        if fp != last_fp {
            last_fp = fp;
            since_heartbeat = 0;
            let payload = cache.snapshot_json();
            if payload.is_empty() {
                continue;
            }
            let frame = format!("data: {}\n\n", payload);
            if stream.write_all(frame.as_bytes()).is_err() || stream.flush().is_err() {
                break;
            }
        } else if since_heartbeat >= STREAM_HEARTBEAT_MS {
            since_heartbeat = 0;
            if stream.write_all(b": keepalive\n\n").is_err() || stream.flush().is_err() {
                break;
            }
        }
    }
}
