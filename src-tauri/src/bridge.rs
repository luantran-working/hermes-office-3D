//! Tiny local HTTP bridge so the web build (and the Android app) can read the
//! same telemetry the desktop window shows.
//!
//! Endpoints:
//!   GET /api/health    -> {"ok":true,"version":"..."}
//!   GET /api/snapshot  -> LabSnapshot JSON (single shot)
//!   GET /api/stream    -> text/event-stream, one `data: <LabSnapshot JSON>` per ~400 ms
//!
//! Enabled by default on 127.0.0.1:4789. Override with:
//!   HERMES_LABS_BRIDGE_PORT=4789   (0 disables, e.g. on Android)
//!   HERMES_LABS_BRIDGE_HOST=0.0.0.0

use crate::hermes::collect_snapshot;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

const DEFAULT_PORT: u16 = 4789;
const STREAM_INTERVAL_MS: u64 = 400;

pub fn start(max_desks: Arc<AtomicUsize>) {
    let port = std::env::var("HERMES_LABS_BRIDGE_PORT")
        .ok()
        .and_then(|v| v.trim().parse::<u16>().ok())
        .unwrap_or(DEFAULT_PORT);

    if port == 0 {
        println!("[bridge] disabled (HERMES_LABS_BRIDGE_PORT=0)");
        return;
    }

    let host = std::env::var("HERMES_LABS_BRIDGE_HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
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
            "[bridge] telemetry available at http://{}/api/snapshot (SSE: /api/stream)",
            addr
        );

        for incoming in listener.incoming() {
            match incoming {
                Ok(stream) => {
                    let desks = Arc::clone(&max_desks);
                    thread::spawn(move || handle_connection(stream, desks));
                }
                Err(err) => eprintln!("[bridge] accept error: {}", err),
            }
        }
    });
}

fn cors_headers() -> &'static str {
    "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\n"
}

fn handle_connection(mut stream: TcpStream, max_desks: Arc<AtomicUsize>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));

    let mut buf = [0u8; 4096];
    let read = match stream.read(&mut buf) {
        Ok(0) | Err(_) => return,
        Ok(n) => n,
    };
    let request = String::from_utf8_lossy(&buf[..read]);
    let mut parts = request.lines().next().unwrap_or("").split_whitespace();
    let method = parts.next().unwrap_or("GET");
    let target = parts.next().unwrap_or("/");
    let path = target.split('?').next().unwrap_or("/");

    if method == "OPTIONS" {
        let _ = write_head(&mut stream, "204 No Content", "text/plain", 0);
        let _ = stream.flush();
        return;
    }

    if method != "GET" && method != "HEAD" {
        let _ = write_body(&mut stream, "405 Method Not Allowed", "text/plain", "method not allowed");
        return;
    }

    match path {
        "/api/health" | "/health" => {
            let body = format!(
                "{{\"ok\":true,\"version\":\"{}\",\"desks\":{}}}",
                env!("CARGO_PKG_VERSION"),
                max_desks.load(Ordering::Relaxed)
            );
            let _ = write_body(&mut stream, "200 OK", "application/json", &body);
        }
        "/api/snapshot" | "/snapshot" => {
            let snapshot = collect_snapshot(max_desks.load(Ordering::Relaxed));
            match serde_json::to_string(&snapshot) {
                Ok(body) => {
                    let _ = write_body(&mut stream, "200 OK", "application/json", &body);
                }
                Err(err) => {
                    let _ = write_body(
                        &mut stream,
                        "500 Internal Server Error",
                        "application/json",
                        &format!("{{\"error\":\"serialize failed: {}\"}}", err),
                    );
                }
            }
        }
        "/api/stream" | "/stream" => stream_events(stream, max_desks),
        "/" => {
            let _ = write_body(
                &mut stream,
                "200 OK",
                "application/json",
                "{\"service\":\"hermes-labs-bridge\",\"endpoints\":[\"/api/snapshot\",\"/api/stream\",\"/api/health\"]}",
            );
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

fn stream_events(mut stream: TcpStream, max_desks: Arc<AtomicUsize>) {
    let head = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nX-Accel-Buffering: no\r\n{}Connection: keep-alive\r\n\r\n",
        cors_headers()
    );
    if stream.write_all(head.as_bytes()).is_err() || stream.flush().is_err() {
        return;
    }

    // Prime the connection so browsers accept the stream immediately.
    if stream.write_all(b": connected\n\n").is_err() || stream.flush().is_err() {
        return;
    }

    loop {
        let snapshot = collect_snapshot(max_desks.load(Ordering::Relaxed));
        let payload = match serde_json::to_string(&snapshot) {
            Ok(payload) => payload,
            Err(_) => break,
        };
        let frame = format!("data: {}\n\n", payload);
        if stream.write_all(frame.as_bytes()).is_err() || stream.flush().is_err() {
            break; // client went away (tab closed, app reloaded, phone slept)
        }
        thread::sleep(Duration::from_millis(STREAM_INTERVAL_MS));
    }
}
