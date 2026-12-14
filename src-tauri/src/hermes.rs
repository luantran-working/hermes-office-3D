use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformStatus {
    pub name: String,
    pub state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GatewayStatus {
    pub running: bool,
    pub pid: Option<u32>,
    pub version: Option<String>,
    pub active_agents: u32,
    pub updated_at: Option<String>,
    pub platforms: Vec<PlatformStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessInfo {
    pub session_id: String,
    pub command: String,
    pub pid: u32,
    pub cwd: String,
    pub parent_session_id: String,
    pub started_at: f64,
    pub has_output_log: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentStep {
    pub id: i64,
    pub role: String,
    pub tool_name: Option<String>,
    pub finish_reason: Option<String>,
    pub preview: String,
    pub timestamp: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentNode {
    pub id: String,
    pub name: String,
    pub channel: String,
    pub role: String,
    pub model: String,
    pub parent_session_id: Option<String>,
    pub cwd: Option<String>,
    pub project_name: Option<String>,
    pub project_color: Option<String>,
    pub status: String, // "thinking" | "tool_use" | "working" | "idle" | "completed"
    pub current_tool: Option<String>,
    pub current_thought: String,
    pub title: String,
    pub message_count: i64,
    pub tool_call_count: i64,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub started_at: f64,
    pub last_activity_at: f64,
    pub has_active_lease: bool,
    pub has_error: bool,
    pub last_error: Option<String>,
    pub active_processes: Vec<ProcessInfo>,
    pub recent_steps: Vec<AgentStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectInfo {
    pub id: String,
    pub name: String,
    pub color: String,
    pub primary_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentFlow {
    pub from_id: String,
    pub to_id: String,
    pub kind: String,
    pub label: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveLogEvent {
    pub timestamp: String,
    pub session_id: Option<String>,
    pub kind: String,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ErrorAlert {
    pub timestamp: String,
    pub session_id: Option<String>,
    pub level: String,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KanbanTask {
    pub id: String,
    pub title: String,
    pub status: String,
    pub priority: i64,
    pub assignee: Option<String>,
    pub session_id: Option<String>,
    pub worker_pid: Option<i64>,
    pub created_at: i64,
    pub started_at: Option<i64>,
    pub completed_at: Option<i64>,
    pub last_failure_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KanbanBoardSummary {
    pub slug: String,
    pub name: String,
    pub color: String,
    pub total: i64,
    pub status_counts: std::collections::BTreeMap<String, i64>,
    pub tasks: Vec<KanbanTask>,
}

/// Max cards returned per board for the on-demand board dialog.
const BOARD_DIALOG_TASKS_PER_BOARD: i64 = 100;

fn read_board_tasks(conn: &Connection) -> Vec<KanbanTask> {
    let mut tasks = Vec::new();
    let sql = "
        SELECT id, title, status, COALESCE(priority, 0), assignee, session_id,
               worker_pid, created_at, started_at, completed_at, last_failure_error
        FROM tasks
        WHERE COALESCE(status, '') <> 'archived'
        ORDER BY
          CASE status
            WHEN 'in_progress' THEN 0
            WHEN 'running' THEN 0
            WHEN 'blocked' THEN 1
            WHEN 'todo' THEN 2
            ELSE 3
          END,
          COALESCE(started_at, created_at) DESC
        LIMIT ?1
    ";

    if let Ok(mut stmt) = conn.prepare(sql) {
        if let Ok(rows) = stmt.query_map([BOARD_DIALOG_TASKS_PER_BOARD], |r| {
            Ok(KanbanTask {
                id: r.get::<_, String>(0)?,
                title: truncate_str(&r.get::<_, String>(1)?, 70),
                status: r.get::<_, String>(2)?,
                priority: r.get::<_, i64>(3)?,
                assignee: r.get::<_, Option<String>>(4)?,
                session_id: r.get::<_, Option<String>>(5)?,
                worker_pid: r.get::<_, Option<i64>>(6)?,
                created_at: r.get::<_, i64>(7)?,
                started_at: r.get::<_, Option<i64>>(8)?,
                completed_at: r.get::<_, Option<i64>>(9)?,
                last_failure_error: r
                    .get::<_, Option<String>>(10)?
                    .map(|s| truncate_str(&s, 100)),
            })
        }) {
            tasks = rows.flatten().collect();
        }
    }
    tasks
}

fn read_board_meta(boards_dir: &Path, slug: &str) -> (String, String) {
    let mut name = slug.to_string();
    let mut color = color_for_slug(slug);
    let meta_path = boards_dir.join(slug).join("board.json");
    if let Ok(raw) = std::fs::read_to_string(&meta_path) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(n) = v.get("name").and_then(|x| x.as_str()) {
                let n = n.trim();
                if !n.is_empty() {
                    name = n.to_string();
                }
            }
            if let Some(c) = v.get("color").and_then(|x| x.as_str()) {
                let c = c.trim();
                if !c.is_empty() {
                    color = c.to_string();
                }
            }
        }
    }
    (name, color)
}

/// On-demand snapshot of every kanban board (one row per boards/*/
/// kanban.db). Kept OUT of the per-tick `collect_snapshot()` hot path — the
/// board dialog fetches this once when opened.
pub fn read_kanban_boards() -> Vec<KanbanBoardSummary> {
    let boards_dir = resolve_hermes_home().join("kanban").join("boards");
    let mut slugs: Vec<String> = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&boards_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                if let Some(s) = p.file_name().and_then(|n| n.to_str()) {
                    slugs.push(s.to_string());
                }
            }
        }
    }
    slugs.sort();

    let mut out = Vec::with_capacity(slugs.len());
    for slug in slugs {
        let (name, color) = read_board_meta(&boards_dir, &slug);
        let db_path = boards_dir.join(&slug).join("kanban.db");
        if !db_path.exists() {
            continue;
        }
        // Fresh read-only handle per board: on-demand call, never blocks writers.
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let conn = match Connection::open_with_flags(&db_path, flags) {
            Ok(c) => c,
            Err(_) => continue,
        };
        let _ = conn.execute_batch("PRAGMA query_only = ON; PRAGMA busy_timeout = 100;");
        let mut status_counts: std::collections::BTreeMap<String, i64> =
            std::collections::BTreeMap::new();
        let mut total: i64 = 0;
        if let Ok(mut stmt) = conn.prepare("SELECT status, COUNT(*) FROM tasks GROUP BY status") {
            if let Ok(rows) = stmt.query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
            }) {
                for row in rows.flatten() {
                    status_counts.insert(row.0, row.1);
                    total += row.1;
                }
            }
        }
        let tasks = read_board_tasks(&conn);
        out.push(KanbanBoardSummary {
            slug,
            name,
            color,
            total,
            status_counts,
            tasks,
        });
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CronJobInfo {
    pub id: String,
    pub name: String,
    pub schedule_display: String,
    pub enabled: bool,
    pub state: String,
    pub next_run_at: Option<String>,
    pub last_run_at: Option<String>,
    pub last_status: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DelegationInfo {
    pub delegation_id: String,
    pub parent_session_id: Option<String>,
    pub origin_session_id: String,
    pub state: String,
    pub dispatched_at: f64,
    pub completed_at: Option<f64>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelUsageStat {
    pub model: String,
    pub sessions: i64,
    pub total_tokens: i64,
    pub tool_calls: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemStats {
    pub total_sessions: i64,
    pub total_messages: i64,
    pub total_tool_calls: i64,
    pub total_input_tokens: i64,
    pub total_output_tokens: i64,
    pub total_cache_read_tokens: i64,
    pub total_api_calls: i64,
    pub today_tokens: i64,
    pub today_tool_calls: i64,
    pub in_flight_tokens: i64,
    pub model_breakdown: Vec<ModelUsageStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HostMetrics {
    pub cpu_percent: f32,
    pub mem_used_mb: u64,
    pub mem_total_mb: u64,
    pub mem_percent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LabSnapshot {
    pub hermes_home: String,
    pub hermes_found: bool,
    pub gateway: GatewayStatus,
    pub host_metrics: HostMetrics,
    pub agents: Vec<AgentNode>,
    pub flows: Vec<AgentFlow>,
    pub processes: Vec<ProcessInfo>,
    pub delegations: Vec<DelegationInfo>,
    pub kanban_tasks: Vec<KanbanTask>,
    pub cron_jobs: Vec<CronJobInfo>,
    pub projects: Vec<ProjectInfo>,
    pub errors: Vec<ErrorAlert>,
    pub events: Vec<LiveLogEvent>,
    pub stats: SystemStats,
    pub collected_at: f64,
    /// Wall time spent inside `collect_snapshot()` in milliseconds.
    /// Always `Some` for live snapshots; `None` for demo/legacy payloads.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub collect_ms: Option<f64>,
}

/// Fallback Hermes home probed once per process (3 x exists() syscalls saved
/// on every call; HERMES_HOME env override is still honoured live).
static CACHED_HERMES_HOME_FALLBACK: OnceLock<PathBuf> = OnceLock::new();

pub fn resolve_hermes_home() -> PathBuf {
    if let Ok(custom) = std::env::var("HERMES_HOME") {
        let p = PathBuf::from(custom);
        if p.exists() {
            return p;
        }
    }
    CACHED_HERMES_HOME_FALLBACK
        .get_or_init(|| {
            if let Ok(local) = std::env::var("LOCALAPPDATA") {
                let p = PathBuf::from(local).join("hermes");
                if p.exists() {
                    return p;
                }
            }
            if let Ok(home) = std::env::var("USERPROFILE") {
                let p = PathBuf::from(home).join(".hermes");
                if p.exists() {
                    return p;
                }
            }
            PathBuf::from(".")
        })
        .clone()
}

pub(crate) fn now_unix_secs() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}

pub(crate) fn truncate_str(s: &str, max_chars: usize) -> String {
    // Fast path + prefix cut: cap the input at ~2x max_chars BEFORE the
    // whitespace-collapse allocation. DB rows can be 120KB; collapsing the
    // whole string just to keep 110 chars cost an alloc + full scan per call.
    // 2x headroom keeps word-boundary behaviour identical for normal text
    // (collapse only shrinks), pathological leading-whitespace aside.
    const HEADROOM: usize = 256;
    let cut_at = max_chars.saturating_mul(2).saturating_add(HEADROOM);
    let prefix: &str = if s.len() > cut_at * 4 {
        // Byte-budget guess first to avoid a char scan on huge inputs, then
        // snap to a char boundary.
        let mut end = cut_at * 4;
        if end > s.len() {
            end = s.len();
        }
        while end > 0 && !s.is_char_boundary(end) {
            end -= 1;
        }
        &s[..end]
    } else {
        s
    };
    // If the prefix already exceeds the char budget incl. headroom, trim it
    // to avoid the intermediate Vec on giant single-line blobs.
    let work: &str = if prefix.chars().count() > cut_at {
        let mut end = 0usize;
        for (count, (idx, _)) in prefix.char_indices().enumerate() {
            if count >= cut_at {
                break;
            }
            end = idx;
        }
        // `end` is the byte index of the last kept char's start; extend to
        // its end.
        let last_len = prefix[end..].chars().next().map(|c| c.len_utf8()).unwrap_or(0);
        &prefix[..end + last_len]
    } else {
        prefix
    };
    let cleaned: String = work.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out = String::new();
    for (idx, ch) in cleaned.chars().enumerate() {
        if idx >= max_chars {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

pub(crate) fn clean_agent_name(display_name: Option<&str>, title: Option<&str>, source: &str, id: &str) -> String {
    if let Some(dn) = display_name {
        let trimmed = dn.trim();
        if !trimmed.is_empty() {
            if let Some(pos) = trimmed.rfind('/') {
                let tail = trimmed[pos + 1..].trim();
                if !tail.is_empty() {
                    return tail.to_string();
                }
            }
            return truncate_str(trimmed, 34);
        }
    }
    if let Some(t) = title {
        let trimmed = t.trim();
        if !trimmed.is_empty() {
            return truncate_str(trimmed, 30);
        }
    }
    let short_id: String = id.chars().take(10).collect();
    format!("{}-{}", source, short_id)
}

pub(crate) fn infer_role(source: &str, parent_session_id: Option<&str>, title: &str) -> String {
    if source == "cron" {
        return "Cron Specialist".to_string();
    }
    if title.to_lowercase().contains("review") || title.to_lowercase().contains("kiểm") {
        return "QA / Reviewer".to_string();
    }
    if parent_session_id.is_some() && source == "subagent" {
        return "Sub-Agent".to_string();
    }
    match source {
        "discord" => "Discord Lead".to_string(),
        "cli" | "local" | "tui" => "Terminal Operator".to_string(),
        "telegram" | "slack" | "whatsapp" => "Channel Agent".to_string(),
        _ => "Lab Agent".to_string(),
    }
}

pub(crate) fn read_gateway_status(home: &Path) -> GatewayStatus {
    let path = home.join("gateway_state.json");
    let Ok(raw) = fs::read_to_string(&path) else {
        return GatewayStatus {
            running: false,
            pid: None,
            version: None,
            active_agents: 0,
            updated_at: None,
            platforms: Vec::new(),
        };
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return GatewayStatus {
            running: false,
            pid: None,
            version: None,
            active_agents: 0,
            updated_at: None,
            platforms: Vec::new(),
        };
    };

    let state_str = v
        .get("gateway_state")
        .and_then(|x| x.as_str())
        .unwrap_or("stopped");
    let pid = v.get("pid").and_then(|x| x.as_u64()).map(|n| n as u32);
    let version = v
        .get("code_version")
        .and_then(|x| x.as_str())
        .map(|s| s.to_string());
    let active_agents = v
        .get("active_agents")
        .and_then(|x| x.as_u64())
        .unwrap_or(0) as u32;
    let updated_at = v
        .get("updated_at")
        .and_then(|x| x.as_str())
        .map(|s| s.to_string());

    let mut platforms = Vec::new();
    if let Some(obj) = v.get("platforms").and_then(|x| x.as_object()) {
        for (k, val) in obj {
            let p_state = val
                .get("state")
                .and_then(|x| x.as_str())
                .unwrap_or("unknown")
                .to_string();
            platforms.push(PlatformStatus {
                name: k.clone(),
                state: p_state,
            });
        }
    }

    GatewayStatus {
        running: state_str == "running",
        pid,
        version,
        active_agents,
        updated_at,
        platforms,
    }
}

/// PIDs observed alive by the last OS enumeration + when it ran.
static ALIVE_PID_CACHE: std::sync::Mutex<Option<(std::time::Instant, HashSet<u32>)>> =
    std::sync::Mutex::new(None);
const ALIVE_PID_TTL_SECS: u64 = 30;

/// One OS enumeration per TTL window (not one per tracked PID): `tasklist`
/// on Windows, `ps` elsewhere. Fail-open — if enumeration fails and there is
/// no cache, the PID is assumed alive so a transient error can't mass-flip
/// sessions to idle.
fn pid_alive(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    {
        let guard = ALIVE_PID_CACHE.lock().ok();
        if let Some(g) = guard.as_ref() {
            if let Some((at, set)) = g.as_ref() {
                if at.elapsed().as_secs() < ALIVE_PID_TTL_SECS {
                    return set.contains(&pid);
                }
            }
        }
    }
    let mut set: HashSet<u32> = HashSet::new();
    #[cfg(target_os = "windows")]
    {
        if let Ok(out) = Command::new("tasklist")
            .args(["/FO", "CSV", "/NH"])
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                // "name","PID",... — PID is the 2nd quoted field.
                let mut fields = line.split("\",\"");
                fields.next();
                if let Some(pid_field) = fields.next() {
                    let pid_field = pid_field.trim_matches('"');
                    if let Ok(p) = pid_field.parse::<u32>() {
                        set.insert(p);
                    }
                }
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(out) = Command::new("ps").args(["-e", "-o", "pid="]).output() {
            let text = String::from_utf8_lossy(&out.stdout);
            for tok in text.split_whitespace() {
                if let Ok(p) = tok.parse::<u32>() {
                    set.insert(p);
                }
            }
        }
    }
    let ok = if set.is_empty() {
        // Enumeration produced nothing (command failed?): fail open unless we
        // somehow have no cache at all to consult — assume alive.
        true
    } else {
        set.contains(&pid)
    };
    if !set.is_empty() {
        if let Ok(mut g) = ALIVE_PID_CACHE.lock() {
            *g = Some((std::time::Instant::now(), set));
        }
    }
    ok
}

fn read_processes(home: &Path) -> Vec<ProcessInfo> {
    let path = home.join("processes.json");
    let Ok(raw) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    let Ok(arr) = serde_json::from_str::<Vec<serde_json::Value>>(&raw) else {
        return Vec::new();
    };

    let log_dir = home.join("logs").join("process-output");
    // One readdir instead of one exists() syscall per row (378 rows/tick).
    // Missing dir -> empty set, same as before (every exists() was false).
    let mut has_log: HashSet<String> = HashSet::new();
    if let Ok(rd) = fs::read_dir(&log_dir) {
        for entry in rd.flatten() {
            if let Some(stem) = entry.path().file_stem().and_then(|s| s.to_str()) {
                has_log.insert(stem.to_string());
            }
        }
    }
    arr.into_iter()
        .filter_map(|item| {
            let session_id = item.get("session_id")?.as_str()?.to_string();
            let command = item.get("command")?.as_str().unwrap_or("").to_string();
            let pid = item.get("pid").and_then(|x| x.as_u64()).unwrap_or(0) as u32;
            let cwd = item
                .get("cwd")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            let parent_session_id = item
                .get("parent_session_id")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            let started_at = item
                .get("started_at")
                .and_then(|x| x.as_f64())
                .unwrap_or(0.0);
            let has_output_log = has_log.contains(&session_id);
            // Drop stale rows: unknown PID or no longer alive at the OS level.
            // Without this, a dead background process pins its session on
            // "working" forever (t_7e5e6550).
            if !pid_alive(pid) {
                return None;
            }
            Some(ProcessInfo {
                session_id,
                command: truncate_str(&command, 100),
                pid,
                cwd,
                parent_session_id,
                started_at,
                has_output_log,
            })
        })
        .collect()
}

fn read_tail_lines(path: &Path, max_bytes: u64) -> Vec<String> {
    let Ok(mut file) = File::open(path) else {
        return Vec::new();
    };
    let Ok(meta) = file.metadata() else {
        return Vec::new();
    };
    let len = meta.len();
    let start = len.saturating_sub(max_bytes);
    if file.seek(SeekFrom::Start(start)).is_err() {
        return Vec::new();
    }
    let mut buf = Vec::new();
    if file.read_to_end(&mut buf).is_err() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&buf);
    let mut lines: Vec<String> = text.lines().map(|l| l.to_string()).collect();
    if start > 0 && !lines.is_empty() {
        lines.remove(0);
    }
    lines
}

fn extract_bracket_session(trimmed: &str) -> Option<String> {
    let open_b = trimmed.find('[')?;
    let close_b = trimmed[open_b + 1..].find(']')?;
    let candidate = &trimmed[open_b + 1..open_b + 1 + close_b];
    if !candidate.contains(' ') && candidate.len() >= 8 {
        Some(candidate.to_string())
    } else {
        None
    }
}

fn parse_kv_int(line: &str, key: &str) -> Option<i64> {
    let idx = line.find(key)?;
    let rest = &line[idx + key.len()..];
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse::<i64>().ok()
}

/// (len, mtime_nanos) signature: one stat() per tick decides whether the
/// 48KB tail re-read + re-parse can be skipped entirely.
fn file_sig(path: &Path) -> Option<(u64, u64)> {
    let meta = fs::metadata(path).ok()?;
    let mtime = meta
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    Some((meta.len(), mtime))
}

type AgentLogParsed = (
    Vec<LiveLogEvent>,
    HashMap<String, (String, Option<String>, String)>,
    HashMap<String, i64>,
);
static AGENT_LOG_CACHE: Mutex<Option<(u64, u64, AgentLogParsed)>> = Mutex::new(None);

type ErrorLogParsed = (Vec<ErrorAlert>, HashMap<String, String>);
static ERROR_LOG_CACHE: Mutex<Option<(u64, u64, ErrorLogParsed)>> = Mutex::new(None);

pub(crate) fn parse_agent_logs(
    home: &Path,
) -> (
    Vec<LiveLogEvent>,
    HashMap<String, (String, Option<String>, String)>,
    HashMap<String, i64>,
) {
    let log_path = home.join("logs").join("agent.log");
    // Unchanged file (same len + mtime) -> reuse last tick's parse.
    // Log rotation/truncation changes len, forcing a re-read.
    if let Some((len, ts)) = file_sig(&log_path) {
        if let Ok(guard) = AGENT_LOG_CACHE.lock() {
            if let Some((c_len, c_ts, ref parsed)) = *guard {
                if c_len == len && c_ts == ts {
                    return parsed.clone();
                }
            }
        }
    } else if let Ok(guard) = AGENT_LOG_CACHE.lock() {
        // Missing file: only reuse the cached empty result when it was also
        // recorded as missing.
        if let Some((c_len, c_ts, ref parsed)) = *guard {
            if c_len == u64::MAX && c_ts == 0 {
                return parsed.clone();
            }
        }
    }
    let parsed = parse_agent_logs_inner(&log_path);
    let (len, ts) = file_sig(&log_path).unwrap_or((u64::MAX, 0));
    if let Ok(mut guard) = AGENT_LOG_CACHE.lock() {
        *guard = Some((len, ts, parsed.clone()));
    }
    parsed
}

fn parse_agent_logs_inner(
    log_path: &Path,
) -> (
    Vec<LiveLogEvent>,
    HashMap<String, (String, Option<String>, String)>,
    HashMap<String, i64>,
) {
    let lines = read_tail_lines(&log_path, 48 * 1024);

    let mut events = Vec::new();
    let mut latest_by_session: HashMap<String, (String, Option<String>, String)> = HashMap::new();
    let mut turn_tokens_by_session: HashMap<String, i64> = HashMap::new();

    // Forward scan over tail lines to compute un-flushed in-flight tokens for active turns
    for line in lines.iter() {
        let trimmed = line.trim();
        if let Some(sid) = extract_bracket_session(trimmed) {
            if trimmed.contains("agent.turn_context: conversation turn:")
                || trimmed.contains("agent.conversation_loop: Turn ended:")
            {
                turn_tokens_by_session.insert(sid, 0);
            } else if trimmed.contains("agent.conversation_loop: API call") {
                let in_tok = parse_kv_int(trimmed, "in=").unwrap_or(0);
                let out_tok = parse_kv_int(trimmed, "out=").unwrap_or(0);
                let entry = turn_tokens_by_session.entry(sid).or_insert(0);
                *entry += in_tok + out_tok;
            }
        }
    }

    for line in lines.iter().rev().take(120) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let timestamp = trimmed.chars().take(19).collect::<String>();
        let session_id = extract_bracket_session(trimmed);

        let (kind, tool_name, summary) = if trimmed.contains("agent.conversation_loop: API call") {
            let s = trimmed
                .split("agent.conversation_loop:")
                .nth(1)
                .unwrap_or(trimmed)
                .trim();
            ("api_call".to_string(), None, truncate_str(s, 110))
        } else if trimmed.contains("agent.tool_executor: tool ") {
            let after = trimmed
                .split("agent.tool_executor: tool ")
                .nth(1)
                .unwrap_or("");
            let tname = after.split_whitespace().next().map(|s| s.to_string());
            ("tool".to_string(), tname, truncate_str(&format!("tool {}", after), 110))
        } else if trimmed.contains("agent.turn_context: conversation turn:") {
            let s = trimmed
                .split("agent.turn_context:")
                .nth(1)
                .unwrap_or(trimmed)
                .trim();
            ("turn_start".to_string(), None, truncate_str(s, 110))
        } else if trimmed.contains("agent.conversation_loop: Turn ended:") {
            let s = trimmed
                .split("agent.conversation_loop:")
                .nth(1)
                .unwrap_or(trimmed)
                .trim();
            ("turn_end".to_string(), None, truncate_str(s, 110))
        } else if trimmed.contains("cron.scheduler:") {
            let s = trimmed.split("cron.scheduler:").nth(1).unwrap_or(trimmed).trim();
            ("cron".to_string(), None, truncate_str(s, 110))
        } else if trimmed.contains("gateway.run:") {
            let s = trimmed.split("gateway.run:").nth(1).unwrap_or(trimmed).trim();
            ("gateway".to_string(), None, truncate_str(s, 110))
        } else {
            continue;
        };

        if let Some(ref sid) = session_id {
            latest_by_session
                .entry(sid.clone())
                .or_insert_with(|| (kind.clone(), tool_name.clone(), summary.clone()));
        }

        if events.len() < 35 {
            events.push(LiveLogEvent {
                timestamp,
                session_id,
                kind,
                summary,
            });
        }
    }

    (events, latest_by_session, turn_tokens_by_session)
}

pub(crate) fn parse_error_logs(home: &Path) -> (Vec<ErrorAlert>, HashMap<String, String>) {
    let err_path = home.join("logs").join("errors.log");
    if let Some((len, ts)) = file_sig(&err_path) {
        if let Ok(guard) = ERROR_LOG_CACHE.lock() {
            if let Some((c_len, c_ts, ref parsed)) = *guard {
                if c_len == len && c_ts == ts {
                    return parsed.clone();
                }
            }
        }
    } else if let Ok(guard) = ERROR_LOG_CACHE.lock() {
        if let Some((c_len, c_ts, ref parsed)) = *guard {
            if c_len == u64::MAX && c_ts == 0 {
                return parsed.clone();
            }
        }
    }
    let parsed = parse_error_logs_inner(&err_path);
    let (len, ts) = file_sig(&err_path).unwrap_or((u64::MAX, 0));
    if let Ok(mut guard) = ERROR_LOG_CACHE.lock() {
        *guard = Some((len, ts, parsed.clone()));
    }
    parsed
}

fn parse_error_logs_inner(err_path: &Path) -> (Vec<ErrorAlert>, HashMap<String, String>) {
    let lines = read_tail_lines(&err_path, 32 * 1024);

    let mut alerts = Vec::new();
    let mut by_session: HashMap<String, String> = HashMap::new();

    for line in lines.iter().rev().take(60) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        // Only treat lines starting with YYYY-MM-DD as top-level log entries
        if trimmed.len() < 19 || !trimmed.chars().take(4).all(|c| c.is_ascii_digit()) {
            continue;
        }
        let timestamp = trimmed.chars().take(19).collect::<String>();
        let level = if trimmed.contains(" ERROR ") {
            "ERROR".to_string()
        } else if trimmed.contains(" WARNING ") {
            "WARNING".to_string()
        } else {
            "WARN".to_string()
        };
        let session_id = extract_bracket_session(trimmed);
        let summary = truncate_str(&trimmed[19..], 125);

        if let Some(ref sid) = session_id {
            // Only flag tool/runtime errors as error alerts on desks, skip benign sanitization notices
            if !trimmed.contains("message_sanitization") {
                by_session.entry(sid.clone()).or_insert_with(|| summary.clone());
            }
        }

        if alerts.len() < 20 {
            alerts.push(ErrorAlert {
                timestamp,
                session_id,
                level,
                summary,
            });
        }
    }

    (alerts, by_session)
}

pub(crate) fn read_cron_jobs(home: &Path) -> Vec<CronJobInfo> {
    let path = home.join("cron").join("jobs.json");
    let Ok(raw) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return Vec::new();
    };
    let Some(arr) = v.get("jobs").and_then(|j| j.as_array()) else {
        return Vec::new();
    };

    arr.iter()
        .filter_map(|item| {
            let id = item.get("id")?.as_str()?.to_string();
            let name = item
                .get("name")
                .and_then(|x| x.as_str())
                .unwrap_or("Unnamed Job")
                .to_string();
            let schedule_display = item
                .get("schedule_display")
                .and_then(|x| x.as_str())
                .unwrap_or("cron")
                .to_string();
            let enabled = item.get("enabled").and_then(|x| x.as_bool()).unwrap_or(true);
            let state = item
                .get("state")
                .and_then(|x| x.as_str())
                .unwrap_or("scheduled")
                .to_string();
            let next_run_at = item
                .get("next_run_at")
                .and_then(|x| x.as_str())
                .map(|s| s.to_string());
            let last_run_at = item
                .get("last_run_at")
                .and_then(|x| x.as_str())
                .map(|s| s.to_string());
            let last_status = item
                .get("last_status")
                .and_then(|x| x.as_str())
                .map(|s| s.to_string());
            let last_error = item
                .get("last_error")
                .and_then(|x| x.as_str())
                .map(|s| truncate_str(s, 100));

            Some(CronJobInfo {
                id,
                name: truncate_str(&name, 48),
                schedule_display,
                enabled,
                state,
                next_run_at,
                last_run_at,
                last_status,
                last_error,
            })
        })
        .collect()
}

fn read_kanban_tasks(home: &Path) -> Vec<KanbanTask> {
    let kpath = home.join("kanban.db");
    with_cached_ro_conn(&KANBAN_CONN, &kpath, |conn| {
        read_kanban_tasks_inner(conn)
    })
    .unwrap_or_default()
}

fn read_kanban_tasks_inner(conn: &Connection) -> Vec<KanbanTask> {
    let mut tasks = Vec::new();
    let sql = "
        SELECT id, title, status, COALESCE(priority, 0), assignee, session_id,
               worker_pid, created_at, started_at, completed_at, last_failure_error
        FROM tasks
        ORDER BY
          CASE status
            WHEN 'in_progress' THEN 0
            WHEN 'running' THEN 0
            WHEN 'blocked' THEN 1
            WHEN 'todo' THEN 2
            ELSE 3
          END,
          COALESCE(started_at, created_at) DESC
        LIMIT 24
    ";

    if let Ok(mut stmt) = conn.prepare(sql) {
        if let Ok(rows) = stmt.query_map([], |r| {
            Ok(KanbanTask {
                id: r.get::<_, String>(0)?,
                title: truncate_str(&r.get::<_, String>(1)?, 70),
                status: r.get::<_, String>(2)?,
                priority: r.get::<_, i64>(3)?,
                assignee: r.get::<_, Option<String>>(4)?,
                session_id: r.get::<_, Option<String>>(5)?,
                worker_pid: r.get::<_, Option<i64>>(6)?,
                created_at: r.get::<_, i64>(7)?,
                started_at: r.get::<_, Option<i64>>(8)?,
                completed_at: r.get::<_, Option<i64>>(9)?,
                last_failure_error: r
                    .get::<_, Option<String>>(10)?
                    .map(|s| truncate_str(&s, 100)),
            })
        }) {
            tasks = rows.flatten().collect();
        }
    }
    tasks
}

pub(crate) fn extract_tool_from_tool_calls_json(raw: Option<&str>) -> Option<String> {
    let raw = raw?;
    let v = serde_json::from_str::<serde_json::Value>(raw).ok()?;
    let arr = v.as_array()?;
    let first = arr.first()?;
    first
        .get("function")
        .and_then(|f| f.get("name"))
        .and_then(|n| n.as_str())
        .or_else(|| first.get("name").and_then(|n| n.as_str()))
        .map(|s| s.to_string())
}

pub(crate) fn empty_system_stats() -> SystemStats {
    SystemStats {
        total_sessions: 0,
        total_messages: 0,
        total_tool_calls: 0,
        total_input_tokens: 0,
        total_output_tokens: 0,
        total_cache_read_tokens: 0,
        total_api_calls: 0,
        today_tokens: 0,
        today_tool_calls: 0,
        in_flight_tokens: 0,
        model_breakdown: Vec::new(),
    }
}

fn read_system_stats(conn: &Connection, now: f64) -> SystemStats {
    let mut stats = empty_system_stats();
    let day_ago = now - 86_400.0;

    if let Ok(row) = conn.query_row(
        "SELECT
            COUNT(*),
            COALESCE(SUM(COALESCE(message_count, 0)), 0),
            COALESCE(SUM(COALESCE(tool_call_count, 0)), 0),
            COALESCE(SUM(COALESCE(input_tokens, 0)), 0),
            COALESCE(SUM(COALESCE(output_tokens, 0)), 0),
            COALESCE(SUM(COALESCE(cache_read_tokens, 0)), 0),
            COALESCE(SUM(COALESCE(api_call_count, 0)), 0),
            COALESCE(SUM(CASE WHEN COALESCE(last_activity_at, started_at) >= ?1 THEN COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0) ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN COALESCE(last_activity_at, started_at) >= ?1 THEN COALESCE(tool_call_count, 0) ELSE 0 END), 0)
         FROM sessions
         WHERE COALESCE(hidden, 0) = 0",
        [day_ago],
        |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, i64>(8)?,
            ))
        },
    ) {
        stats.total_sessions = row.0;
        stats.total_messages = row.1;
        stats.total_tool_calls = row.2;
        stats.total_input_tokens = row.3;
        stats.total_output_tokens = row.4;
        stats.total_cache_read_tokens = row.5;
        stats.total_api_calls = row.6;
        stats.today_tokens = row.7;
        stats.today_tool_calls = row.8;
    }

    if let Ok(mut stmt) = conn.prepare(
        "SELECT
            COALESCE(NULLIF(TRIM(model), ''), 'unknown') as mdl,
            COUNT(*) as sess_cnt,
            COALESCE(SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0)), 0) as tok_sum,
            COALESCE(SUM(COALESCE(tool_call_count, 0)), 0) as tool_sum
         FROM sessions
         WHERE COALESCE(hidden, 0) = 0 AND COALESCE(message_count, 0) > 0
         GROUP BY mdl
         ORDER BY tok_sum DESC
         LIMIT 5",
    ) {
        if let Ok(rows) = stmt.query_map([], |r| {
            Ok(ModelUsageStat {
                model: r.get::<_, String>(0)?,
                sessions: r.get::<_, i64>(1)?,
                total_tokens: r.get::<_, i64>(2)?,
                tool_calls: r.get::<_, i64>(3)?,
            })
        }) {
            stats.model_breakdown = rows.flatten().collect();
        }
    }

    stats
}

pub fn read_process_output_log(session_id: &str) -> Result<String, String> {
    if session_id.is_empty()
        || !session_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("Invalid process session_id".to_string());
    }
    let home = resolve_hermes_home();
    let path = home
        .join("logs")
        .join("process-output")
        .join(format!("{}.log", session_id));
    if !path.exists() {
        return Err(format!("Log file not found for {}", session_id));
    }
    let lines = read_tail_lines(&path, 16 * 1024);
    let tail: Vec<String> = lines.into_iter().rev().take(120).collect::<Vec<_>>().into_iter().rev().collect();
    Ok(tail.join("\n"))
}

pub fn open_local_directory(path_str: &str) -> Result<(), String> {
    let p = Path::new(path_str);
    if !p.exists() || !p.is_dir() {
        return Err(format!("Directory does not exist: {}", path_str));
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(p)
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {}", e))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        Command::new("xdg-open")
            .arg(p)
            .spawn()
            .map_err(|e| format!("Failed to open directory: {}", e))?;
    }
    Ok(())
}

pub fn kill_tracked_process(pid: u32) -> Result<(), String> {
    let home = resolve_hermes_home();
    let procs = read_processes(&home);
    if !procs.iter().any(|p| p.pid == pid) {
        return Err(format!("PID {} is not tracked in Hermes processes.json", pid));
    }
    #[cfg(target_os = "windows")]
    {
        let status = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .status()
            .map_err(|e| format!("Failed to run taskkill: {}", e))?;
        if !status.success() {
            return Err(format!("taskkill exited with status {}", status));
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let status = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .status()
            .map_err(|e| format!("Failed to run kill: {}", e))?;
        if !status.success() {
            return Err(format!("kill exited with status {}", status));
        }
    }
    Ok(())
}

const PROJECT_PALETTE: [&str; 6] = [
    "#38bdf8", "#818cf8", "#10b981", "#f59e0b", "#ec4899", "#06b6d4",
];

pub(crate) fn color_for_slug(slug: &str) -> String {
    let hash: usize = slug.bytes().fold(0usize, |acc, b| acc.wrapping_add(b as usize));
    PROJECT_PALETTE[hash % PROJECT_PALETTE.len()].to_string()
}

pub(crate) fn read_projects(home: &Path) -> Vec<ProjectInfo> {
    let ppath = home.join("projects.db");
    with_cached_ro_conn(&PROJECTS_CONN, &ppath, |conn| {
        read_projects_inner(conn)
    })
    .unwrap_or_default()
}

fn read_projects_inner(conn: &Connection) -> Vec<ProjectInfo> {
    let mut out = Vec::new();
    if let Ok(mut stmt) = conn.prepare(
        "SELECT id, slug, name, color, primary_path FROM projects WHERE COALESCE(archived, 0) = 0",
    ) {
        if let Ok(rows) = stmt.query_map([], |r| {
            let slug = r.get::<_, String>(1)?;
            let color = r
                .get::<_, Option<String>>(3)?
                .filter(|c| !c.trim().is_empty())
                .unwrap_or_else(|| color_for_slug(&slug));
            Ok(ProjectInfo {
                id: r.get::<_, String>(0)?,
                name: r.get::<_, String>(2)?,
                color,
                primary_path: r.get::<_, Option<String>>(4)?,
            })
        }) {
            out.extend(rows.flatten());
        }
    }

    if let Ok(mut stmt) = conn.prepare("SELECT root, label FROM discovered_repos LIMIT 12") {
        if let Ok(rows) = stmt.query_map([], |r| {
            let root = r.get::<_, String>(0)?;
            let label = r
                .get::<_, Option<String>>(1)?
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| {
                    Path::new(&root)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("repo")
                        .to_string()
                });
            Ok(ProjectInfo {
                id: format!("repo:{}", label),
                color: color_for_slug(&label),
                name: label,
                primary_path: Some(root),
            })
        }) {
            for p in rows.flatten() {
                if !out.iter().any(|x| x.name.eq_ignore_ascii_case(&p.name)) {
                    out.push(p);
                }
            }
        }
    }
    out
}

pub(crate) fn infer_agent_project(
    projects: &[ProjectInfo],
    cwd: Option<&str>,
    display_name: Option<&str>,
    name: &str,
) -> (Option<String>, Option<String>) {
    if let Some(c) = cwd {
        let lower_c = c.to_lowercase();
        for p in projects {
            if let Some(ref pp) = p.primary_path {
                if lower_c.starts_with(&pp.to_lowercase()) {
                    return (Some(p.name.clone()), Some(p.color.clone()));
                }
            }
        }
        // Extract meaningful folder name if not just C:\Users\admin
        if !lower_c.ends_with("\\admin") && !lower_c.ends_with("/admin") {
            if let Some(leaf) = Path::new(c).file_name().and_then(|n| n.to_str()) {
                let clean = leaf.trim();
                if !clean.is_empty() && !clean.starts_with("t_") {
                    return (Some(clean.to_string()), Some(color_for_slug(clean)));
                }
            }
        }
    }

    // Check Discord channel tag like "#du-an-smart-class-iit"
    let source_name = display_name.unwrap_or(name);
    if let Some(idx) = source_name.find("#du-an-") {
        let tail = source_name[idx + 7..]
            .split_whitespace()
            .next()
            .unwrap_or("")
            .trim_matches('/');
        if !tail.is_empty() {
            return (Some(tail.to_string()), Some(color_for_slug(tail)));
        }
    }
    (None, None)
}

static PREV_CPU_TIMES: std::sync::Mutex<Option<(u64, u64)>> = std::sync::Mutex::new(None);

/// Long-lived read-only SQLite handles, one per thread (the telemetry
/// producer is a single thread, so this is effectively one connection per DB
/// kept across ticks). Reopened automatically when the file's (len, mtime)
/// signature changes (rotation/replace) or the path changes.
/// query_only + busy_timeout(100ms) preserved: never locks Hermes' DBs.
pub(crate) fn open_readonly_conn(path: &Path) -> Option<Connection> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let conn = Connection::open_with_flags(path, flags).ok()?;
    let _ = conn.execute_batch("PRAGMA query_only = ON; PRAGMA busy_timeout = 100;");
    Some(conn)
}

/// Cached read-only handle: (db path, len, mtime_nanos, connection).
type RoConnSlot = RefCell<Option<(PathBuf, u64, u64, Connection)>>;

thread_local! {
    static STATE_CONN: RoConnSlot = const { RefCell::new(None) };
    static KANBAN_CONN: RoConnSlot = const { RefCell::new(None) };
    static PROJECTS_CONN: RoConnSlot = const { RefCell::new(None) };
}

/// Run `f` with the thread's cached read-only connection for `path`,
/// reopening when the file changed. Returns `None` when the DB can't be
/// opened at all (caller falls back to the previous empty behaviour).
fn with_cached_ro_conn<T>(
    cell: &'static std::thread::LocalKey<RoConnSlot>,
    path: &Path,
    f: impl FnOnce(&Connection) -> T,
) -> Option<T> {
    cell.with(|slot| {
        let mut borrow = slot.borrow_mut();
        let sig = file_sig(path);
        let stale = match (&*borrow, &sig) {
            (Some((p, l, t, _)), Some((nl, nt))) => p != path || *l != *nl || *t != *nt,
            (Some(_), None) => true,
            (None, _) => true,
        };
        if stale {
            let fresh = sig.and_then(|(l, t)| {
                open_readonly_conn(path).map(|c| (path.to_path_buf(), l, t, c))
            });
            // Missing file: don't keep a dead handle around.
            *borrow = fresh;
        }
        borrow
            .as_ref()
            .map(|(_, _, _, conn)| f(conn))
    })
}

#[cfg(target_os = "windows")]
fn collect_host_metrics() -> HostMetrics {
    #[repr(C)]
    struct FileTime {
        low: u32,
        high: u32,
    }
    #[repr(C)]
    struct MemoryStatusEx {
        dw_length: u32,
        dw_memory_load: u32,
        ull_total_phys: u64,
        ull_avail_phys: u64,
        ull_total_page_file: u64,
        ull_avail_page_file: u64,
        ull_total_virtual: u64,
        ull_avail_virtual: u64,
        ull_avail_extended_virtual: u64,
    }
    extern "system" {
        fn GlobalMemoryStatusEx(lpBuffer: *mut MemoryStatusEx) -> i32;
        fn GetSystemTimes(
            lpIdleTime: *mut FileTime,
            lpKernelTime: *mut FileTime,
            lpUserTime: *mut FileTime,
        ) -> i32;
    }

    let mut mem_used_mb = 0u64;
    let mut mem_total_mb = 0u64;
    let mut mem_percent = 0.0f32;
    unsafe {
        let mut ms = std::mem::zeroed::<MemoryStatusEx>();
        ms.dw_length = std::mem::size_of::<MemoryStatusEx>() as u32;
        if GlobalMemoryStatusEx(&mut ms) != 0 && ms.ull_total_phys > 0 {
            mem_total_mb = ms.ull_total_phys / (1024 * 1024);
            let used_bytes = ms.ull_total_phys.saturating_sub(ms.ull_avail_phys);
            mem_used_mb = used_bytes / (1024 * 1024);
            mem_percent = ((used_bytes as f64 / ms.ull_total_phys as f64) * 100.0) as f32;
        }
    }

    let mut cpu_percent = 0.0f32;
    unsafe {
        let mut idle = FileTime { low: 0, high: 0 };
        let mut kernel = FileTime { low: 0, high: 0 };
        let mut user = FileTime { low: 0, high: 0 };
        if GetSystemTimes(&mut idle, &mut kernel, &mut user) != 0 {
            let to_u64 = |f: FileTime| ((f.high as u64) << 32) | (f.low as u64);
            let idle_t = to_u64(idle);
            let total_t = to_u64(kernel).saturating_add(to_u64(user));
            if let Ok(mut guard) = PREV_CPU_TIMES.lock() {
                if let Some((prev_idle, prev_total)) = *guard {
                    let d_total = total_t.saturating_sub(prev_total);
                    let d_idle = idle_t.saturating_sub(prev_idle);
                    if d_total > 0 {
                        let busy = d_total.saturating_sub(d_idle) as f64;
                        cpu_percent = ((busy / d_total as f64) * 100.0).clamp(0.0, 100.0) as f32;
                    }
                }
                *guard = Some((idle_t, total_t));
            }
        }
    }

    HostMetrics {
        cpu_percent: (cpu_percent * 10.0).round() / 10.0,
        mem_used_mb,
        mem_total_mb,
        mem_percent: (mem_percent * 10.0).round() / 10.0,
    }
}

#[cfg(not(target_os = "windows"))]
fn collect_host_metrics() -> HostMetrics {
    let mut mem_total_mb = 0u64;
    let mut mem_avail_mb = 0u64;
    if let Ok(meminfo) = fs::read_to_string("/proc/meminfo") {
        for line in meminfo.lines() {
            if let Some(rest) = line.strip_prefix("MemTotal:") {
                if let Some(kb) = rest.split_whitespace().next().and_then(|s| s.parse::<u64>().ok()) {
                    mem_total_mb = kb / 1024;
                }
            } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
                if let Some(kb) = rest.split_whitespace().next().and_then(|s| s.parse::<u64>().ok()) {
                    mem_avail_mb = kb / 1024;
                }
            }
        }
    }
    let mem_used_mb = mem_total_mb.saturating_sub(mem_avail_mb);
    let mem_percent = if mem_total_mb > 0 {
        ((mem_used_mb as f64 / mem_total_mb as f64) * 100.0) as f32
    } else {
        0.0
    };

    let mut cpu_percent = 0.0f32;
    if let Ok(stat) = fs::read_to_string("/proc/stat") {
        if let Some(cpu_line) = stat.lines().next() {
            let nums: Vec<u64> = cpu_line
                .split_whitespace()
                .skip(1)
                .filter_map(|s| s.parse::<u64>().ok())
                .collect();
            if nums.len() >= 4 {
                let idle = nums[3] + nums.get(4).copied().unwrap_or(0);
                let total: u64 = nums.iter().sum();
                if let Ok(mut guard) = PREV_CPU_TIMES.lock() {
                    if let Some((prev_idle, prev_total)) = *guard {
                        let d_total = total.saturating_sub(prev_total);
                        let d_idle = idle.saturating_sub(prev_idle);
                        if d_total > 0 {
                            cpu_percent =
                                ((d_total.saturating_sub(d_idle) as f64 / d_total as f64) * 100.0)
                                    .clamp(0.0, 100.0) as f32;
                        }
                    }
                    *guard = Some((idle, total));
                }
            }
        }
    }

    HostMetrics {
        cpu_percent: (cpu_percent * 10.0).round() / 10.0,
        mem_used_mb,
        mem_total_mb,
        mem_percent: (mem_percent * 10.0).round() / 10.0,
    }
}

struct SessionRow {
    id: String,
    source: String,
    display_name: Option<String>,
    title_opt: Option<String>,
    model_opt: Option<String>,
    parent_session_id: Option<String>,
    session_cwd: Option<String>,
    started_at: f64,
    ended_at: Option<f64>,
    last_activity_at: f64,
    message_count: i64,
    tool_call_count: i64,
    input_tokens: i64,
    output_tokens: i64,
}

struct MsgRow {
    id: i64,
    role: String,
    tool_name: Option<String>,
    finish_reason: Option<String>,
    /// SUBSTR(content, 1, 2048): previews keep 110 chars after collapse,
    /// so output is identical while 120KB blobs never cross the wire.
    content_head: String,
    tool_calls: Option<String>,
    timestamp: f64,
}

struct StateParts {
    stats: SystemStats,
    active_leases: HashSet<String>,
    sessions: Vec<SessionRow>,
    messages_by_session: HashMap<String, Vec<MsgRow>>,
    delegations: Vec<DelegationInfo>,
}

/// Single prepare + single scan for the 10 newest messages of ALL visible
/// sessions (window function) — replaces N per-agent prepares per tick.
fn read_recent_messages_batched(
    conn: &Connection,
    session_ids: &[String],
) -> HashMap<String, Vec<MsgRow>> {
    let mut out: HashMap<String, Vec<MsgRow>> = HashMap::new();
    if session_ids.is_empty() {
        return out;
    }
    let placeholders = session_ids.iter().map(|_| "?").collect::<Vec<_>>().join(",");
    let sql = format!(
        "SELECT session_id, id, role, tool_name, finish_reason, content_head, tool_calls, timestamp FROM (
           SELECT session_id, id, role, tool_name, finish_reason,
                  SUBSTR(COALESCE(content, ''), 1, 2048) AS content_head,
                  tool_calls, timestamp,
                  ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY id DESC) AS rn
           FROM messages WHERE session_id IN ({})
         ) WHERE rn <= 10 ORDER BY session_id, id DESC",
        placeholders
    );
    if let Ok(mut stmt) = conn.prepare(&sql) {
        let params = rusqlite::params_from_iter(session_ids.iter());
        if let Ok(rows) = stmt.query_map(params, |mrow| {
            Ok((
                mrow.get::<_, String>(0)?,
                mrow.get::<_, i64>(1)?,
                mrow.get::<_, String>(2)?,
                mrow.get::<_, Option<String>>(3)?,
                mrow.get::<_, Option<String>>(4)?,
                mrow.get::<_, String>(5)?,
                mrow.get::<_, Option<String>>(6)?,
                mrow.get::<_, f64>(7)?,
            ))
        }) {
            for m in rows.flatten() {
                out.entry(m.0.clone()).or_default().push(MsgRow {
                    id: m.1,
                    role: m.2,
                    tool_name: m.3,
                    finish_reason: m.4,
                    content_head: m.5,
                    tool_calls: m.6,
                    timestamp: m.7,
                });
            }
        }
    }
    out
}

/// Everything that needs state.db, served from the thread's long-lived
/// read-only handle: 1 connection per tick instead of 1 open + N prepares.
fn collect_state_parts(
    conn: &Connection,
    desk_limit: i64,
    now: f64,
    turn_tokens_by_session: &HashMap<String, i64>,
) -> StateParts {
    let mut stats = read_system_stats(conn, now);

    // 1. Active turn leases
    let mut active_leases: HashSet<String> = HashSet::new();
    if let Ok(mut stmt) = conn.prepare("SELECT conversation_id FROM session_turn_leases") {
        if let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(0)) {
            for r in rows.flatten() {
                active_leases.insert(r);
            }
        }
    }

    // Add live un-flushed tokens for active leased turns from agent.log
    let in_flight: i64 = active_leases
        .iter()
        .filter_map(|sid| turn_tokens_by_session.get(sid))
        .sum();
    stats.in_flight_tokens = in_flight;

    // 2. Recent sessions
    let mut sessions: Vec<SessionRow> = Vec::new();
    let session_sql = "
        SELECT id, source, display_name, title, model, parent_session_id, cwd,
               started_at, ended_at, COALESCE(last_activity_at, started_at) as last_act,
               COALESCE(message_count, 0), COALESCE(tool_call_count, 0),
               COALESCE(input_tokens, 0), COALESCE(output_tokens, 0)
        FROM sessions
        WHERE COALESCE(hidden, 0) = 0
          AND (COALESCE(message_count, 0) > 0 OR id IN (SELECT conversation_id FROM session_turn_leases))
        ORDER BY
          CASE WHEN id IN (SELECT conversation_id FROM session_turn_leases) THEN 0 ELSE 1 END,
          COALESCE(last_activity_at, started_at) DESC
        LIMIT ?1
    ";
    if let Ok(mut stmt) = conn.prepare(session_sql) {
        if let Ok(rows) = stmt.query_map([desk_limit], |row| {
            Ok(SessionRow {
                id: row.get::<_, String>(0)?,
                source: row.get::<_, String>(1)?,
                display_name: row.get::<_, Option<String>>(2)?,
                title_opt: row.get::<_, Option<String>>(3)?,
                model_opt: row.get::<_, Option<String>>(4)?,
                parent_session_id: row.get::<_, Option<String>>(5)?,
                session_cwd: row.get::<_, Option<String>>(6)?,
                started_at: row.get::<_, f64>(7)?,
                ended_at: row.get::<_, Option<f64>>(8)?,
                last_activity_at: row.get::<_, f64>(9)?,
                message_count: row.get::<_, i64>(10)?,
                tool_call_count: row.get::<_, i64>(11)?,
                input_tokens: row.get::<_, i64>(12)?,
                output_tokens: row.get::<_, i64>(13)?,
            })
        }) {
            sessions.extend(rows.flatten());
        }
    }

    let ids: Vec<String> = sessions.iter().map(|s| s.id.clone()).collect();
    let messages_by_session = read_recent_messages_batched(conn, &ids);

    // 3. Recent async delegations
    let mut delegations: Vec<DelegationInfo> = Vec::new();
    if let Ok(mut dstmt) = conn.prepare(
        "SELECT delegation_id, parent_session_id, origin_session_id, state, dispatched_at, completed_at, COALESCE(task_json, '')
         FROM async_delegations
         ORDER BY dispatched_at DESC
         LIMIT 10",
    ) {
        if let Ok(drows) = dstmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, f64>(4)?,
                row.get::<_, Option<f64>>(5)?,
                row.get::<_, String>(6)?,
            ))
        }) {
            for d in drows.flatten() {
                delegations.push(DelegationInfo {
                    delegation_id: d.0,
                    parent_session_id: d.1,
                    origin_session_id: d.2,
                    state: d.3,
                    dispatched_at: d.4,
                    completed_at: d.5,
                    summary: truncate_str(&d.6, 100),
                });
            }
        }
    }

    StateParts {
        stats,
        active_leases,
        sessions,
        messages_by_session,
        delegations,
    }
}

pub fn collect_snapshot(max_desks: usize) -> LabSnapshot {
    let t0 = std::time::Instant::now();
    let desk_limit = max_desks.clamp(4, 24) as i64;
    let home = resolve_hermes_home();
    let db_path = home.join("state.db");
    let now = now_unix_secs();

    let gateway = read_gateway_status(&home);
    let host_metrics = collect_host_metrics();
    let processes = read_processes(&home);
    let (events, latest_logs, turn_tokens_by_session) = parse_agent_logs(&home);
    let (errors, error_by_session) = parse_error_logs(&home);
    let cron_jobs = read_cron_jobs(&home);
    let kanban_tasks = read_kanban_tasks(&home);
    let mut projects = read_projects(&home);

    if !db_path.exists() {
        return LabSnapshot {
            hermes_home: home.to_string_lossy().to_string(),
            hermes_found: false,
            gateway,
            host_metrics,
            agents: Vec::new(),
            flows: Vec::new(),
            processes,
            delegations: Vec::new(),
            kanban_tasks,
            cron_jobs,
            projects,
            errors,
            events,
            stats: empty_system_stats(),
            collected_at: now,
            collect_ms: Some(t0.elapsed().as_secs_f64() * 1000.0),
        };
    }

    let Some(parts) = with_cached_ro_conn(&STATE_CONN, &db_path, |conn| {
        collect_state_parts(conn, desk_limit, now, &turn_tokens_by_session)
    }) else {
        return LabSnapshot {
            hermes_home: home.to_string_lossy().to_string(),
            hermes_found: false,
            gateway,
            host_metrics,
            agents: Vec::new(),
            flows: Vec::new(),
            processes,
            delegations: Vec::new(),
            kanban_tasks,
            cron_jobs,
            projects,
            errors,
            events,
            stats: empty_system_stats(),
            collected_at: now,
            collect_ms: Some(t0.elapsed().as_secs_f64() * 1000.0),
        };
    };
    let StateParts {
        stats,
        active_leases,
        sessions,
        messages_by_session,
        delegations,
    } = parts;

    // 2. Recent sessions
    let mut agents: Vec<AgentNode> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();

    for srow in sessions {
        let SessionRow {
            id,
            source,
            display_name,
            title_opt,
            model_opt,
            parent_session_id,
            session_cwd,
            started_at,
            ended_at,
            last_activity_at,
            message_count,
            tool_call_count,
            input_tokens,
            output_tokens,
        } = srow;

        {
            {
                seen_ids.insert(id.clone());
                let title = title_opt.clone().unwrap_or_else(|| "Untitled task".to_string());
                let name = clean_agent_name(
                    display_name.as_deref(),
                    title_opt.as_deref(),
                    &source,
                    &id,
                );
                let model = model_opt.unwrap_or_else(|| "unknown".to_string());
                let role = infer_role(&source, parent_session_id.as_deref(), &title);
                // A lease row alone doesn't mean "running": interrupted
                // deliveries leave orphaned leases behind. Only trust a lease
                // whose session showed activity in the last 15 minutes; older
                // than that, the turn is dead and the session falls through
                // to completed/idle below (t_7e5e6550).
                let has_active_lease =
                    active_leases.contains(&id) && now - last_activity_at < 900.0;

                let mut recent_steps: Vec<AgentStep> = Vec::new();
                let mut latest_msg_role: Option<String> = None;
                let mut latest_finish_reason: Option<String> = None;
                let mut latest_tool_name: Option<String> = None;
                let mut latest_preview = String::new();

                // Pre-batched: 10 newest messages for every session came from
                // ONE window-function query (no per-agent prepare, content
                // capped at 2048 chars). tool_calls JSON parsed lazily only
                // when tool_name is null.
                if let Some(msgs) = messages_by_session.get(&id) {
                    for (idx, m) in msgs.iter().enumerate() {
                        let eff_tool = m.tool_name.clone().or_else(|| {
                            m.tool_calls
                                .as_deref()
                                .and_then(|s| extract_tool_from_tool_calls_json(Some(s)))
                        });

                        let preview = if !m.content_head.trim().is_empty() {
                            truncate_str(&m.content_head, 110)
                        } else if let Some(ref t) = eff_tool {
                            format!("Calling tool: {}", t)
                        } else {
                            format!("({})", m.role)
                        };

                        if idx == 0 {
                            latest_msg_role = Some(m.role.clone());
                            latest_finish_reason = m.finish_reason.clone();
                            latest_tool_name = eff_tool.clone();
                            latest_preview = preview.clone();
                        }

                        recent_steps.push(AgentStep {
                            id: m.id,
                            role: m.role.clone(),
                            tool_name: eff_tool,
                            finish_reason: m.finish_reason.clone(),
                            preview,
                            timestamp: m.timestamp,
                        });
                    }
                }
                recent_steps.reverse();

                let agent_procs: Vec<ProcessInfo> = processes
                    .iter()
                    .filter(|p| p.parent_session_id == id || p.session_id == id)
                    .cloned()
                    .collect();

                let eff_cwd = session_cwd
                    .filter(|s| !s.trim().is_empty())
                    .or_else(|| agent_procs.first().map(|p| p.cwd.clone()).filter(|s| !s.is_empty()));

                let (project_name, project_color) = infer_agent_project(
                    &projects,
                    eff_cwd.as_deref(),
                    display_name.as_deref(),
                    &name,
                );
                if let (Some(ref pn), Some(ref pc)) = (&project_name, &project_color) {
                    if !projects.iter().any(|p| p.name.eq_ignore_ascii_case(pn)) {
                        projects.push(ProjectInfo {
                            id: format!("inferred:{}", pn),
                            name: pn.clone(),
                            color: pc.clone(),
                            primary_path: eff_cwd.clone(),
                        });
                    }
                }

                let last_error = error_by_session.get(&id).cloned();
                let has_error = last_error.is_some();

                let (status, current_tool, current_thought) = if has_active_lease {
                    if let Some((lkind, ltool, lsummary)) = latest_logs.get(&id) {
                        if lkind == "tool" {
                            (
                                "tool_use".to_string(),
                                ltool.clone().or(latest_tool_name.clone()),
                                lsummary.clone(),
                            )
                        } else if lkind == "api_call" || lkind == "turn_start" {
                            (
                                "thinking".to_string(),
                                latest_tool_name.clone(),
                                lsummary.clone(),
                            )
                        } else {
                            (
                                "working".to_string(),
                                latest_tool_name.clone(),
                                lsummary.clone(),
                            )
                        }
                    } else if latest_finish_reason.as_deref() == Some("tool_calls") {
                        (
                            "tool_use".to_string(),
                            latest_tool_name.clone(),
                            latest_preview.clone(),
                        )
                    } else if latest_msg_role.as_deref() == Some("tool")
                        || latest_msg_role.as_deref() == Some("user")
                    {
                        (
                            "thinking".to_string(),
                            None,
                            "Reasoning next action…".to_string(),
                        )
                    } else {
                        ("working".to_string(), latest_tool_name.clone(), latest_preview.clone())
                    }
                } else if !agent_procs.is_empty() {
                    (
                        "working".to_string(),
                        Some("background_proc".to_string()),
                        format!("Running: {}", agent_procs[0].command),
                    )
                } else if ended_at.is_some() {
                    (
                        "completed".to_string(),
                        None,
                        if latest_preview.is_empty() {
                            truncate_str(&title, 70)
                        } else {
                            latest_preview.clone()
                        },
                    )
                } else {
                    (
                        "idle".to_string(),
                        None,
                        if latest_preview.is_empty() {
                            truncate_str(&title, 70)
                        } else {
                            latest_preview.clone()
                        },
                    )
                };

                agents.push(AgentNode {
                    id,
                    name,
                    channel: source,
                    role,
                    model,
                    parent_session_id,
                    cwd: eff_cwd,
                    project_name,
                    project_color,
                    status,
                    current_tool,
                    current_thought,
                    title: truncate_str(&title, 80),
                    message_count,
                    tool_call_count,
                    input_tokens,
                    output_tokens,
                    started_at,
                    last_activity_at,
                    has_active_lease,
                    has_error,
                    last_error,
                    active_processes: agent_procs,
                    recent_steps,
                });
            }
        }
    }

    // 4. Build 3D flows
    let mut flows: Vec<AgentFlow> = Vec::new();
    for agent in &agents {
        let is_active = matches!(agent.status.as_str(), "thinking" | "tool_use" | "working");
        if is_active {
            flows.push(AgentFlow {
                from_id: "gateway-core".to_string(),
                to_id: agent.id.clone(),
                kind: "gateway_active".to_string(),
                label: agent
                    .current_tool
                    .clone()
                    .unwrap_or_else(|| agent.model.clone()),
                active: true,
            });
        }
        if let Some(ref pid) = agent.parent_session_id {
            if seen_ids.contains(pid) {
                flows.push(AgentFlow {
                    from_id: pid.clone(),
                    to_id: agent.id.clone(),
                    kind: "delegation".to_string(),
                    label: "handoff".to_string(),
                    active: is_active,
                });
            }
        }
    }

    LabSnapshot {
        hermes_home: home.to_string_lossy().to_string(),
        hermes_found: true,
        gateway,
        host_metrics,
        agents,
        flows,
        processes,
        delegations,
        kanban_tasks,
        cron_jobs,
        projects,
        errors,
        events,
        stats,
        collected_at: now,
        collect_ms: Some(t0.elapsed().as_secs_f64() * 1000.0),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessageItem {
    pub id: i64,
    pub role: String,
    pub content: String,
    pub tool_name: Option<String>,
    pub timestamp: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatStreamEvent {
    pub run_id: String,
    pub session_id: String,
    pub event_type: String, // "init" | "text" | "tool_use" | "tool_result" | "result" | "error" | "done"
    pub text: String,
    pub tool_name: Option<String>,
    pub is_error: bool,
    pub exit_code: Option<i32>,
}

pub fn read_session_chat_history(session_id: &str) -> Result<Vec<ChatMessageItem>, String> {
    let home = resolve_hermes_home();
    let db_path = home.join("state.db");
    if !db_path.exists() {
        return Ok(Vec::new());
    }
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let conn = Connection::open_with_flags(&db_path, flags)
        .map_err(|e| format!("Failed to open state.db: {}", e))?;
    let _ = conn.execute_batch("PRAGMA query_only = ON; PRAGMA busy_timeout = 100;");

    let mut stmt = conn
        .prepare(
            "SELECT id, role, COALESCE(content, ''), tool_name, tool_calls, timestamp
             FROM messages
             WHERE session_id = ?1
               AND role IN ('user', 'assistant', 'tool')
               AND COALESCE(_compressed_summary, 0) = 0
             ORDER BY id DESC
             LIMIT 60",
        )
        .map_err(|e| format!("Query error: {}", e))?;

    let rows = stmt
        .query_map([session_id], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, f64>(5)?,
            ))
        })
        .map_err(|e| format!("Row error: {}", e))?;

    let mut items: Vec<ChatMessageItem> = Vec::new();
    for row in rows.flatten() {
        let (id, role, content, tool_name, tool_calls, timestamp) = row;
        let eff_tool = tool_name.or_else(|| extract_tool_from_tool_calls_json(tool_calls.as_deref()));
        let trimmed = content.trim();
        let display_content = if !trimmed.is_empty() {
            if role == "tool" && trimmed.chars().count() > 800 {
                let head: String = trimmed.chars().take(800).collect();
                format!("{}…", head)
            } else {
                trimmed.to_string()
            }
        } else if let Some(ref t) = eff_tool {
            format!("Calling tool: {}", t)
        } else {
            continue;
        };
        items.push(ChatMessageItem {
            id,
            role,
            content: display_content,
            tool_name: eff_tool,
            timestamp,
        });
    }
    items.reverse();
    Ok(items)
}

pub fn stage_attachment_file(file_name: &str, bytes: &[u8]) -> Result<String, String> {
    let home = resolve_hermes_home();
    let dir = home.join("cache").join("lab_attachments");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create attachments dir: {}", e))?;

    let safe_name: String = file_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let final_name = if safe_name.is_empty() {
        "attachment.bin".to_string()
    } else {
        safe_name
    };

    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let dest = dir.join(format!("{}_{}", ms, final_name));
    fs::write(&dest, bytes).map_err(|e| format!("Failed to write attachment: {}", e))?;
    Ok(dest.to_string_lossy().to_string())
}

fn resolve_hermes_exe(home: &Path) -> PathBuf {
    let local_exe = home.join("bin").join("hermes.exe");
    if local_exe.exists() {
        return local_exe;
    }
    PathBuf::from("hermes")
}

pub type SharedChatEvents = Arc<Mutex<HashMap<String, Vec<ChatStreamEvent>>>>;

fn push_chat_event(
    app: Option<&AppHandle>,
    events_store: Option<&SharedChatEvents>,
    ev: ChatStreamEvent,
) {
    if let Some(store) = events_store {
        if let Ok(mut map) = store.lock() {
            let entry = map.entry(ev.run_id.clone()).or_default();
            if entry.len() > 800 {
                entry.drain(0..200);
            }
            entry.push(ev.clone());
            // Cap total stored runs so long-running desktop bridge never leaks memory
            if map.len() > 32 {
                if let Some(oldest_key) = map.keys().min().cloned() {
                    if oldest_key != ev.run_id {
                        map.remove(&oldest_key);
                    }
                }
            }
        }
    }
    if let Some(app_handle) = app {
        let _ = app_handle.emit("hermes-chat-event", &ev);
    }
}

pub fn spawn_session_chat_with_store(
    app: Option<AppHandle>,
    events_store: Option<SharedChatEvents>,
    active_pids: Arc<Mutex<HashMap<String, u32>>>,
    session_id: Option<String>,
    prompt: String,
    attachment_paths: Vec<String>,
    model: Option<String>,
    cwd: Option<String>,
) -> Result<String, String> {
    let home = resolve_hermes_home();
    let exe = resolve_hermes_exe(&home);

    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let run_id = format!("run_{}", ms);
    let initial_sid = session_id.clone().unwrap_or_default();

    let mut full_prompt = prompt.trim().to_string();
    if !attachment_paths.is_empty() {
        let list = attachment_paths
            .iter()
            .map(|p| format!("- {}", p))
            .collect::<Vec<_>>()
            .join("\n");
        if full_prompt.is_empty() {
            full_prompt = format!("Please inspect the attached file(s):\n{}", list);
        } else {
            full_prompt.push_str(&format!("\n\n[Attached local file(s):\n{}]", list));
        }
    }

    if full_prompt.is_empty() {
        return Err("Prompt cannot be empty".to_string());
    }

    let mut cmd = Command::new(&exe);
    cmd.arg("chat");
    let is_resuming = session_id
        .as_ref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    if let Some(ref sid) = session_id {
        if !sid.trim().is_empty() {
            cmd.arg("--resume").arg(sid.trim());
        }
    }
    if !is_resuming {
        if let Some(ref m) = model {
            if !m.trim().is_empty() {
                cmd.arg("--model").arg(m.trim());
            }
        }
        if let Some(ref dir) = cwd {
            if !dir.trim().is_empty() && Path::new(dir.trim()).is_dir() {
                cmd.arg("--in").arg(dir.trim());
            }
        }
    }
    cmd.args(["--query-file", "-", "--format", "stream-json", "--oneshot"]);
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start Hermes CLI ({}): {}", exe.display(), e))?;

    let pid = child.id();
    if let Ok(mut map) = active_pids.lock() {
        map.insert(run_id.clone(), pid);
    }

    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(full_prompt.as_bytes());
        let _ = stdin.flush();
    }

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let run_id_clone = run_id.clone();
    let sid_clone = initial_sid.clone();
    let app_clone = app.clone();

    thread::spawn(move || {
        let stderr_buf = Arc::new(Mutex::new(String::new()));
        let stderr_handle = if let Some(err_stream) = stderr {
            let err_buf_ref = Arc::clone(&stderr_buf);
            Some(thread::spawn(move || {
                let reader = BufReader::new(err_stream);
                for line in reader.lines().map_while(Result::ok) {
                    if let Ok(mut b) = err_buf_ref.lock() {
                        if b.len() < 4000 {
                            b.push_str(&line);
                            b.push('\n');
                        }
                    }
                }
            }))
        } else {
            None
        };

        let mut resolved_sid = sid_clone.clone();
        let mut saw_result = false;

        if let Some(out_stream) = stdout {
            let reader = BufReader::new(out_stream);
            for line in reader.lines().map_while(Result::ok) {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(trimmed) {
                    let ev_type = v.get("type").and_then(|x| x.as_str()).unwrap_or("");
                    if let Some(s) = v.get("session_id").and_then(|x| x.as_str()) {
                        if !s.is_empty() {
                            resolved_sid = s.to_string();
                        }
                    }
                    match ev_type {
                        "system" => {
                            push_chat_event(
                                app_clone.as_ref(),
                                events_store.as_ref(),
                                ChatStreamEvent {
                                    run_id: run_id_clone.clone(),
                                    session_id: resolved_sid.clone(),
                                    event_type: "init".to_string(),
                                    text: String::new(),
                                    tool_name: None,
                                    is_error: false,
                                    exit_code: None,
                                },
                            );
                        }
                        "text" => {
                            let text = v.get("text").and_then(|x| x.as_str()).unwrap_or("").to_string();
                            if !text.is_empty() {
                                push_chat_event(
                                    app_clone.as_ref(),
                                    events_store.as_ref(),
                                    ChatStreamEvent {
                                        run_id: run_id_clone.clone(),
                                        session_id: resolved_sid.clone(),
                                        event_type: "text".to_string(),
                                        text,
                                        tool_name: None,
                                        is_error: false,
                                        exit_code: None,
                                    },
                                );
                            }
                        }
                        "tool_use" => {
                            let name = v.get("name").and_then(|x| x.as_str()).map(|s| s.to_string());
                            let input_preview = v
                                .get("input")
                                .map(|i| truncate_str(&i.to_string(), 160))
                                .unwrap_or_default();
                            push_chat_event(
                                app_clone.as_ref(),
                                events_store.as_ref(),
                                ChatStreamEvent {
                                    run_id: run_id_clone.clone(),
                                    session_id: resolved_sid.clone(),
                                    event_type: "tool_use".to_string(),
                                    text: input_preview,
                                    tool_name: name,
                                    is_error: false,
                                    exit_code: None,
                                },
                            );
                        }
                        "tool_result" => {
                            let name = v.get("name").and_then(|x| x.as_str()).map(|s| s.to_string());
                            let out = v
                                .get("output")
                                .and_then(|x| x.as_str())
                                .map(|s| truncate_str(s, 300))
                                .unwrap_or_default();
                            let is_err = v.get("is_error").and_then(|x| x.as_bool()).unwrap_or(false);
                            push_chat_event(
                                app_clone.as_ref(),
                                events_store.as_ref(),
                                ChatStreamEvent {
                                    run_id: run_id_clone.clone(),
                                    session_id: resolved_sid.clone(),
                                    event_type: "tool_result".to_string(),
                                    text: out,
                                    tool_name: name,
                                    is_error: is_err,
                                    exit_code: None,
                                },
                            );
                        }
                        "result" => {
                            saw_result = true;
                            let text = v.get("text").and_then(|x| x.as_str()).unwrap_or("").to_string();
                            let err = v.get("error").and_then(|x| x.as_str()).unwrap_or("").to_string();
                            let exit_code = v.get("exit_code").and_then(|x| x.as_i64()).map(|n| n as i32);
                            push_chat_event(
                                app_clone.as_ref(),
                                events_store.as_ref(),
                                ChatStreamEvent {
                                    run_id: run_id_clone.clone(),
                                    session_id: resolved_sid.clone(),
                                    event_type: "result".to_string(),
                                    text: if !err.is_empty() { err } else { text },
                                    tool_name: None,
                                    is_error: exit_code.unwrap_or(0) != 0,
                                    exit_code,
                                },
                            );
                        }
                        _ => {}
                    }
                }
            }
        }

        let status = child.wait().ok();
        if let Some(h) = stderr_handle {
            let _ = h.join();
        }
        if let Ok(mut map) = active_pids.lock() {
            map.remove(&run_id_clone);
        }

        let code = status.and_then(|s| s.code());
        if !saw_result {
            let err_text = stderr_buf
                .lock()
                .map(|b| b.trim().to_string())
                .unwrap_or_default();
            push_chat_event(
                app_clone.as_ref(),
                events_store.as_ref(),
                ChatStreamEvent {
                    run_id: run_id_clone,
                    session_id: resolved_sid,
                    event_type: if code.unwrap_or(0) != 0 && !err_text.is_empty() {
                        "error".to_string()
                    } else {
                        "done".to_string()
                    },
                    text: err_text,
                    tool_name: None,
                    is_error: code.unwrap_or(0) != 0,
                    exit_code: code,
                },
            );
        }
    });

    Ok(run_id)
}

pub fn spawn_session_chat(
    app: AppHandle,
    active_pids: Arc<Mutex<HashMap<String, u32>>>,
    session_id: Option<String>,
    prompt: String,
    attachment_paths: Vec<String>,
    model: Option<String>,
    cwd: Option<String>,
) -> Result<String, String> {
    spawn_session_chat_with_store(
        Some(app),
        None,
        active_pids,
        session_id,
        prompt,
        attachment_paths,
        model,
        cwd,
    )
}

pub fn cancel_chat_run(
    active_pids: &Arc<Mutex<HashMap<String, u32>>>,
    run_id: &str,
) -> Result<(), String> {
    let pid = {
        let map = active_pids.lock().map_err(|_| "Lock error".to_string())?;
        map.get(run_id).copied()
    };
    let Some(pid) = pid else {
        return Ok(());
    };
    #[cfg(target_os = "windows")]
    {
        let _ = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(0x08000000)
            .status();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .status();
    }
    Ok(())
}

pub fn create_kanban_task_entry(
    title: &str,
    body: &str,
    priority: i64,
) -> Result<String, String> {
    let clean_title = title.trim();
    if clean_title.is_empty() {
        return Err("Task title cannot be empty".to_string());
    }
    let home = resolve_hermes_home();
    let kpath = home.join("kanban.db");
    if !kpath.exists() {
        return Err("kanban.db not found in Hermes home".to_string());
    }
    let conn = Connection::open(&kpath)
        .map_err(|e| format!("Failed to open kanban.db: {}", e))?;
    let _ = conn.execute_batch("PRAGMA busy_timeout = 500;");

    let now_secs = now_unix_secs() as i64;
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let task_id = format!("t_{:08x}", (ms & 0xffff_ffff) as u32);

    conn.execute(
        "INSERT INTO tasks (id, title, body, assignee, status, priority, created_by, created_at)
         VALUES (?1, ?2, ?3, 'default', 'todo', ?4, 'hermes-office-3d', ?5)",
        rusqlite::params![task_id, clean_title, body.trim(), priority, now_secs],
    )
    .map_err(|e| format!("Failed to insert kanban task: {}", e))?;

    Ok(task_id)
}

pub fn update_kanban_task_status_entry(task_id: &str, status: &str) -> Result<(), String> {
    let clean_status = status.trim();
    if !matches!(clean_status, "todo" | "in_progress" | "done" | "blocked") {
        return Err(format!("Unsupported kanban status: {}", clean_status));
    }
    let home = resolve_hermes_home();
    let kpath = home.join("kanban.db");
    if !kpath.exists() {
        return Err("kanban.db not found in Hermes home".to_string());
    }
    let conn = Connection::open(&kpath)
        .map_err(|e| format!("Failed to open kanban.db: {}", e))?;
    let _ = conn.execute_batch("PRAGMA busy_timeout = 500;");
    let now_secs = now_unix_secs() as i64;

    if clean_status == "done" {
        conn.execute(
            "UPDATE tasks SET status = 'done', completed_at = COALESCE(completed_at, ?2) WHERE id = ?1",
            rusqlite::params![task_id.trim(), now_secs],
        )
        .map_err(|e| format!("Failed to update kanban task: {}", e))?;
    } else if clean_status == "in_progress" {
        conn.execute(
            "UPDATE tasks SET status = 'in_progress', started_at = COALESCE(started_at, ?2) WHERE id = ?1",
            rusqlite::params![task_id.trim(), now_secs],
        )
        .map_err(|e| format!("Failed to update kanban task: {}", e))?;
    } else {
        conn.execute(
            "UPDATE tasks SET status = ?2 WHERE id = ?1",
            rusqlite::params![task_id.trim(), clean_status],
        )
        .map_err(|e| format!("Failed to update kanban task: {}", e))?;
    }
    Ok(())
}

pub fn delete_kanban_task_entry(task_id: &str) -> Result<(), String> {
    let home = resolve_hermes_home();
    let kpath = home.join("kanban.db");
    if !kpath.exists() {
        return Err("kanban.db not found in Hermes home".to_string());
    }
    let conn = Connection::open(&kpath)
        .map_err(|e| format!("Failed to open kanban.db: {}", e))?;
    let _ = conn.execute_batch("PRAGMA busy_timeout = 500;");
    conn.execute("DELETE FROM tasks WHERE id = ?1", rusqlite::params![task_id.trim()])
        .map_err(|e| format!("Failed to delete kanban task: {}", e))?;
    Ok(())
}

pub fn trigger_cron_job_entry(job_id: &str) -> Result<String, String> {
    let clean_id = job_id.trim();
    if clean_id.is_empty() {
        return Err("Cron job id cannot be empty".to_string());
    }
    let home = resolve_hermes_home();
    let exe = resolve_hermes_exe(&home);
    let mut cmd = Command::new(&exe);
    cmd.args(["cron", "run", clean_id]);
    cmd.stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000);
    cmd.spawn()
        .map_err(|e| format!("Failed to trigger cron job ({}): {}", exe.display(), e))?;
    Ok(format!("Triggered cron job {}", clean_id))
}

pub fn toggle_cron_job_entry(job_id: &str, enabled: bool) -> Result<(), String> {
    let clean_id = job_id.trim();
    let home = resolve_hermes_home();
    let path = home.join("cron").join("jobs.json");
    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read cron/jobs.json: {}", e))?;
    let mut v: serde_json::Value = serde_json::from_str(&raw)
        .map_err(|e| format!("Invalid cron/jobs.json: {}", e))?;
    let mut found = false;
    if let Some(arr) = v.get_mut("jobs").and_then(|j| j.as_array_mut()) {
        for item in arr.iter_mut() {
            if item.get("id").and_then(|x| x.as_str()) == Some(clean_id) {
                if let Some(obj) = item.as_object_mut() {
                    obj.insert("enabled".to_string(), serde_json::Value::Bool(enabled));
                    found = true;
                }
            }
        }
    }
    if !found {
        return Err(format!("Cron job {} not found", clean_id));
    }
    let updated = serde_json::to_string_pretty(&v)
        .map_err(|e| format!("Failed to serialize cron/jobs.json: {}", e))?;
    fs::write(&path, updated).map_err(|e| format!("Failed to write cron/jobs.json: {}", e))?;
    Ok(())
}

pub fn save_lab_screenshot_png(bytes: &[u8]) -> Result<String, String> {
    let base_dir = if let Ok(profile) = std::env::var("USERPROFILE") {
        PathBuf::from(profile).join("Pictures").join("HermesOffice3D")
    } else {
        resolve_hermes_home().join("cache").join("screenshots")
    };
    fs::create_dir_all(&base_dir)
        .map_err(|e| format!("Failed to create screenshot directory: {}", e))?;

    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let dest = base_dir.join(format!("hermes-office-3d-{}.png", ms));
    fs::write(&dest, bytes).map_err(|e| format!("Failed to save screenshot: {}", e))?;
    Ok(dest.to_string_lossy().to_string())
}

pub fn save_session_report_md(file_name: &str, content: &str) -> Result<String, String> {
    let base_dir = if let Ok(profile) = std::env::var("USERPROFILE") {
        PathBuf::from(profile).join("Documents").join("HermesOffice3D")
    } else {
        resolve_hermes_home().join("cache").join("reports")
    };
    fs::create_dir_all(&base_dir)
        .map_err(|e| format!("Failed to create reports directory: {}", e))?;

    let safe_name: String = Path::new(file_name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("session-report.md")
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let dest = base_dir.join(safe_name);
    fs::write(&dest, content.as_bytes()).map_err(|e| format!("Failed to write report: {}", e))?;
    Ok(dest.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_reads_local_hermes_safely() {
        let snap = collect_snapshot(12);
        assert!(!snap.hermes_home.is_empty());
        println!(
            "Hermes found: {}, gateway: {}, agents: {}, kanban: {}, cron: {}, errors: {}",
            snap.hermes_found,
            snap.gateway.running,
            snap.agents.len(),
            snap.kanban_tasks.len(),
            snap.cron_jobs.len(),
            snap.errors.len()
        );
    }
}
