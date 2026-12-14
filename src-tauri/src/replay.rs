//! Replay 24h — reconstruct the office at an arbitrary point in the recent past.
//!
//! Binding contract: `docs/replay-24h.md`. Two entry points:
//!
//! * [`get_lab_timeline`] — per-minute activity buckets + markers + session
//!   spans + digest for the last `hours` (1..=72, default 24).
//! * [`get_lab_snapshot_at`] — a `LabSnapshot` rebuilt as of `at`, from
//!   `state.db` / `kanban.db` / `cron/jobs.json` / the log tails.
//!
//! Everything here is strictly read-only and every SQL column is looked up
//! defensively (COALESCE + PRAGMA introspection): a missing/legacy column or a
//! failed query degrades to an empty list, never a panic.
//!
//! Reconstruction rules that matter (see the doc for the full list):
//! * never invent telemetry: no host metrics, no leases, no OS processes;
//! * token counts are prorated by `messages <= at / max(message_count, 1)`;
//! * "thinking" is never returned for a past moment.

use crate::hermes::{
    clean_agent_name, empty_system_stats, extract_tool_from_tool_calls_json, infer_agent_project,
    infer_role, now_unix_secs, open_readonly_conn, parse_agent_logs, parse_error_logs,
    read_cron_jobs, read_gateway_status, read_projects, resolve_hermes_home, truncate_str, AgentFlow,
    AgentNode, AgentStep, CronJobInfo, ErrorAlert, GatewayStatus, HostMetrics, KanbanTask,
    LabSnapshot, LiveLogEvent, ModelUsageStat, ProjectInfo, SystemStats,
};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::Instant;

/// Markers kept in a timeline; older ones are dropped first (newest survive).
const MAX_MARKERS: usize = 400;
/// Errors/events returned in a rebuilt snapshot (and per timeline window).
const MAX_LOG_ITEMS: usize = 40;
/// Hard cap on timeline resolution: 72h at one minute per bucket.
const MAX_MINUTES: usize = 72 * 60 + 2;
/// A session that ended up to 15 minutes before `at` still keeps its desk
/// (state "completed"), like the live office keeps recently finished desks.
/// The contract's `ended_at >= at` filter alone would make the mandated
/// "ended before T -> completed" case unreachable.
const SESSION_GRACE_SECS: f64 = 900.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplayMinute {
    /// Unix secs at the start of the minute.
    pub ts: f64,
    pub messages: i64,
    pub tool_calls: i64,
    pub errors: i64,
    pub active_sessions: i64,
    /// Estimated token delta in this minute (prorated per session).
    pub tokens: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplayMarker {
    pub ts: f64,
    /// "session_start" | "session_end" | "card_done" | "card_started" | "cron_run" | "error"
    pub kind: String,
    pub label: String,
    pub session_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplaySessionSpan {
    pub id: String,
    pub name: String,
    pub model: String,
    pub project_name: Option<String>,
    pub started_at: f64,
    pub last_activity_at: f64,
    pub ended_at: Option<f64>,
    pub messages: i64,
    pub tool_calls: i64,
    pub tokens: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplayDigest {
    pub sessions: i64,
    /// Minutes with any activity (messages, tool calls or errors).
    pub active_minutes: i64,
    pub messages: i64,
    pub tool_calls: i64,
    pub tokens: i64,
    pub cards_done: i64,
    pub cron_runs: i64,
    pub errors: i64,
    /// Bucket start of the busiest minute; `0.0` when nothing happened.
    pub busiest_minute_ts: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LabTimeline {
    pub from_ts: f64,
    pub to_ts: f64,
    /// One entry for every minute in [from_ts, to_ts]; empty minutes are zero.
    pub minutes: Vec<ReplayMinute>,
    /// At most 400 markers, newest kept.
    pub markers: Vec<ReplayMarker>,
    pub sessions: Vec<ReplaySessionSpan>,
    pub digest: ReplayDigest,
}

// ---------------------------------------------------------------------------
// Public API (Tauri commands + bridge)
// ---------------------------------------------------------------------------

/// Per-minute activity for the last `hours` (default 24, clamped 1..=72).
pub fn get_lab_timeline(hours: Option<f64>) -> LabTimeline {
    let hours = hours.filter(|h| h.is_finite()).unwrap_or(24.0).clamp(1.0, 72.0);
    let now = now_unix_secs();
    build_timeline(&resolve_hermes_home(), now - hours * 3600.0, now)
}

/// Snapshot rebuilt as of `at` (unix secs).
///
/// The contract requires `host_metrics = null`, but `hermes::LabSnapshot`
/// types that field as a non-optional struct, so the value is nulled at the
/// serialization boundary (the JSON shape still matches `/api/snapshot`).
/// `collect_snapshot_at()` keeps a zeroed placeholder for callers that need
/// the typed struct.
pub fn get_lab_snapshot_at(at: f64, max_desks: Option<usize>) -> serde_json::Value {
    lab_snapshot_at_json(at, max_desks)
}

/// Same as [`get_lab_snapshot_at`] with the home directory resolved here —
/// used by the bridge (`GET /api/snapshot?at=`).
pub fn lab_snapshot_at_json(at: f64, max_desks: Option<usize>) -> serde_json::Value {
    let limit = max_desks.unwrap_or(12);
    snapshot_to_json(collect_snapshot_at(&resolve_hermes_home(), at, limit))
}

fn snapshot_to_json(snapshot: LabSnapshot) -> serde_json::Value {
    let mut value = serde_json::to_value(&snapshot).unwrap_or_else(|_| serde_json::json!({}));
    if let Some(obj) = value.as_object_mut() {
        // Nothing was measured in the past: emit null instead of fake zeros.
        obj.insert("host_metrics".to_string(), serde_json::Value::Null);
    }
    value
}

// Naming aliases from `docs/replay-24h.md` §Rust. The wire/command names stay
// `get_lab_timeline` / `get_lab_snapshot_at` (the frontend invokes those), but
// the contract also names the typed entry points, so keep both reachable.

/// [`get_lab_timeline`] under the contract's name.
#[allow(dead_code)]
pub fn read_lab_timeline(hours: Option<f64>) -> LabTimeline {
    get_lab_timeline(hours)
}

/// [`collect_snapshot_at`] with the home directory resolved and the desk /
/// `at` sanitising the commands do. Typed accessor for Rust callers; the
/// commands use the JSON variant so `host_metrics` can be `null` on the wire.
#[allow(dead_code)]
pub fn snapshot_at(at: f64, max_desks: Option<usize>) -> LabSnapshot {
    collect_snapshot_at(&resolve_hermes_home(), at, max_desks.unwrap_or(12))
}

// ---------------------------------------------------------------------------
// Timestamps
// ---------------------------------------------------------------------------

/// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// Local UTC offset in seconds (cached). Hermes' log lines are written in
/// local wall-clock time while `state.db` stores unix secs.
#[cfg(target_os = "windows")]
fn local_offset_secs() -> i64 {
    #[repr(C)]
    struct SystemTimeParts {
        year: u16,
        month: u16,
        day_of_week: u16,
        day: u16,
        hour: u16,
        minute: u16,
        second: u16,
        milliseconds: u16,
    }
    #[repr(C)]
    struct TimeZoneInformation {
        bias: i32,
        standard_name: [u16; 32],
        standard_date: SystemTimeParts,
        standard_bias: i32,
        daylight_name: [u16; 32],
        daylight_date: SystemTimeParts,
        daylight_bias: i32,
    }
    extern "system" {
        fn GetTimeZoneInformation(tzi: *mut TimeZoneInformation) -> u32;
    }
    const TIME_ZONE_ID_INVALID: u32 = 0xFFFF_FFFF;
    const TIME_ZONE_ID_DAYLIGHT: u32 = 2;
    static OFFSET: std::sync::OnceLock<i64> = std::sync::OnceLock::new();
    *OFFSET.get_or_init(|| unsafe {
        let mut tzi: TimeZoneInformation = std::mem::zeroed();
        let id = GetTimeZoneInformation(&mut tzi);
        if id == TIME_ZONE_ID_INVALID {
            return 0;
        }
        let mut bias = tzi.bias as i64;
        if id == TIME_ZONE_ID_DAYLIGHT {
            bias += tzi.daylight_bias as i64;
        }
        // UTC = local + bias (minutes) => local = UTC - bias.
        -bias * 60
    })
}

/// Offsets are unavailable without a tz database here; UTC is used as-is.
#[cfg(not(target_os = "windows"))]
fn local_offset_secs() -> i64 {
    0
}

/// Parse a Hermes log timestamp `"YYYY-MM-DD HH:MM:SS"` (local time) to unix
/// seconds. Returns `None` for anything that doesn't look like one.
fn parse_log_ts(raw: &str) -> Option<f64> {
    let bytes = raw.as_bytes();
    if bytes.len() < 19 {
        return None;
    }
    let year: i64 = raw.get(0..4)?.parse().ok()?;
    let month: i64 = raw.get(5..7)?.parse().ok()?;
    let day: i64 = raw.get(8..10)?.parse().ok()?;
    let hour: i64 = raw.get(11..13)?.parse().ok()?;
    let minute: i64 = raw.get(14..16)?.parse().ok()?;
    let second: i64 = raw.get(17..19)?.parse().ok()?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let days = days_from_civil(year, month, day);
    Some((days * 86_400 + hour * 3_600 + minute * 60 + second) as f64 - local_offset_secs() as f64)
}

// ---------------------------------------------------------------------------
// SQLite helpers
// ---------------------------------------------------------------------------

fn table_columns(conn: &Connection, table: &str) -> HashSet<String> {
    let mut out = HashSet::new();
    if let Ok(mut stmt) = conn.prepare(&format!("PRAGMA table_info({})", table)) {
        if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(1)) {
            out.extend(rows.flatten());
        }
    }
    out
}

/// `COALESCE(col, fallback)` when the column exists, else the literal fallback.
fn col_expr(cols: &HashSet<String>, name: &str, fallback: &str) -> String {
    if cols.contains(name) {
        format!("COALESCE({}, {})", name, fallback)
    } else {
        fallback.to_string()
    }
}

/// The bare column when it exists, else a literal (`NULL` / `''`).
fn raw_col(cols: &HashSet<String>, name: &str, fallback: &str) -> String {
    if cols.contains(name) {
        name.to_string()
    } else {
        fallback.to_string()
    }
}

struct ReplaySessionRow {
    id: String,
    source: String,
    display_name: Option<String>,
    title: Option<String>,
    model: Option<String>,
    parent_session_id: Option<String>,
    cwd: Option<String>,
    started_at: f64,
    ended_at: Option<f64>,
    last_activity_at: f64,
    message_count: i64,
    input_tokens: i64,
    output_tokens: i64,
}

/// Sessions visible at `at` (or, with `from`, sessions active inside the
/// window), newest activity first. Missing columns fall back to literals so a
/// legacy `state.db` still yields rows instead of an empty list.
fn read_session_rows(
    conn: &Connection,
    cols: &HashSet<String>,
    at: f64,
    from: Option<f64>,
    limit: usize,
) -> Vec<ReplaySessionRow> {
    let started = col_expr(cols, "started_at", "0");
    let ended = raw_col(cols, "ended_at", "NULL");
    let last_activity = if cols.contains("last_activity_at") {
        format!("COALESCE(last_activity_at, {})", started)
    } else {
        started.clone()
    };
    let hidden_filter = if cols.contains("hidden") {
        "COALESCE(hidden, 0) = 0"
    } else {
        "1 = 1"
    };
    let msg_filter = if cols.contains("message_count") {
        "(COALESCE(message_count, 0) > 0 OR EXISTS (SELECT 1 FROM messages m WHERE m.session_id = sessions.id AND m.timestamp <= ?1))"
    } else {
        "EXISTS (SELECT 1 FROM messages m WHERE m.session_id = sessions.id AND m.timestamp <= ?1)"
    };
    let window_clause = match from {
        Some(from) => format!(" AND {} >= {}", last_activity, from),
        None => String::new(),
    };
    let ended_floor = format!("?1 - {}", SESSION_GRACE_SECS);

    let sql = format!(
        "SELECT {}, {}, {}, {}, {}, {}, {},
                {}, {}, {},
                {}, {}, {}
         FROM sessions
         WHERE {hidden} AND COALESCE({started}, 0) <= ?1
           AND ({ended} IS NULL OR {ended} >= {ended_floor})
           AND {msg_filter}{window}
         ORDER BY {last_activity} DESC
         LIMIT ?2",
        raw_col(cols, "id", "''"),
        col_expr(cols, "source", "'unknown'"),
        raw_col(cols, "display_name", "NULL"),
        raw_col(cols, "title", "NULL"),
        raw_col(cols, "model", "NULL"),
        raw_col(cols, "parent_session_id", "NULL"),
        raw_col(cols, "cwd", "NULL"),
        started,
        ended,
        last_activity,
        col_expr(cols, "message_count", "0"),
        col_expr(cols, "input_tokens", "0"),
        col_expr(cols, "output_tokens", "0"),
        hidden = hidden_filter,
        msg_filter = msg_filter,
        window = window_clause,
        ended_floor = ended_floor,
    );

    let mut out = Vec::new();
    if let Ok(mut stmt) = conn.prepare(&sql) {
        if let Ok(rows) = stmt.query_map(rusqlite::params![at, limit as i64], |r| {
            Ok(ReplaySessionRow {
                id: r.get::<_, String>(0)?,
                source: r.get::<_, String>(1)?,
                display_name: r.get::<_, Option<String>>(2)?,
                title: r.get::<_, Option<String>>(3)?,
                model: r.get::<_, Option<String>>(4)?,
                parent_session_id: r.get::<_, Option<String>>(5)?,
                cwd: r.get::<_, Option<String>>(6)?,
                started_at: r.get::<_, f64>(7)?,
                ended_at: r.get::<_, Option<f64>>(8)?,
                last_activity_at: r.get::<_, f64>(9)?,
                message_count: r.get::<_, i64>(10)?,
                input_tokens: r.get::<_, i64>(11)?,
                output_tokens: r.get::<_, i64>(12)?,
            })
        }) {
            out.extend(rows.flatten());
        }
    }
    out
}

#[derive(Clone)]
struct ReplayMsg {
    id: i64,
    role: String,
    tool_name: Option<String>,
    finish_reason: Option<String>,
    content_head: String,
    tool_calls: Option<String>,
    timestamp: f64,
}

/// `(session_id) -> (messages<=at, tool messages<=at)` and the 10 newest
/// messages<=at per session, in `(A)` two aggregated queries instead of one
/// query per session.
type MsgCounts = HashMap<String, (i64, i64)>;

fn read_messages_at(
    conn: &Connection,
    mcols: &HashSet<String>,
    ids: &[String],
    at: f64,
) -> (MsgCounts, HashMap<String, Vec<ReplayMsg>>) {
    let mut counts: MsgCounts = HashMap::new();
    let mut recent: HashMap<String, Vec<ReplayMsg>> = HashMap::new();
    if ids.is_empty() || !mcols.contains("timestamp") {
        return (counts, recent);
    }
    let placeholders = ids.iter().map(|_| "?").collect::<Vec<_>>().join(",");

    let count_sql = format!(
        "SELECT session_id, COUNT(*),
                SUM(CASE WHEN {} = 'tool' OR ({} IS NOT NULL AND {} <> '') THEN 1 ELSE 0 END)
         FROM messages
         WHERE timestamp <= ? AND session_id IN ({})
         GROUP BY session_id",
        raw_col(mcols, "role", "''"),
        raw_col(mcols, "tool_name", "NULL"),
        raw_col(mcols, "tool_name", "NULL"),
        placeholders
    );
    let mut params: Vec<rusqlite::types::Value> = Vec::with_capacity(ids.len() + 1);
    params.push(at.into());
    params.extend(ids.iter().map(|id| id.clone().into()));
    if let Ok(mut stmt) = conn.prepare(&count_sql) {
        if let Ok(rows) = stmt.query_map(rusqlite::params_from_iter(params.iter()), |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<i64>>(2)?.unwrap_or(0),
            ))
        }) {
            for row in rows.flatten() {
                counts.insert(row.0, (row.1, row.2));
            }
        }
    }

    let role = raw_col(mcols, "role", "'unknown'");
    let tool_name = raw_col(mcols, "tool_name", "NULL");
    let finish_reason = raw_col(mcols, "finish_reason", "NULL");
    let content = raw_col(mcols, "content", "''");
    let tool_calls = raw_col(mcols, "tool_calls", "NULL");
    let recent_sql = format!(
        "SELECT session_id, id, role, tool_name, finish_reason, content_head, tool_calls, timestamp FROM (
           SELECT session_id, id, {role} AS role, {tool_name} AS tool_name,
                  {finish_reason} AS finish_reason,
                  SUBSTR(COALESCE({content}, ''), 1, 2048) AS content_head,
                  {tool_calls} AS tool_calls,
                  timestamp,
                  ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY id DESC) AS rn
           FROM messages
           WHERE timestamp <= ? AND session_id IN ({placeholders})
         ) WHERE rn <= 10 ORDER BY session_id, id DESC",
        role = role,
        tool_name = tool_name,
        finish_reason = finish_reason,
        content = content,
        tool_calls = tool_calls,
        placeholders = placeholders
    );
    if let Ok(mut stmt) = conn.prepare(&recent_sql) {
        let mut params2: Vec<rusqlite::types::Value> = Vec::with_capacity(ids.len() + 1);
        params2.push(at.into());
        params2.extend(ids.iter().map(|id| id.clone().into()));
        if let Ok(rows) = stmt.query_map(rusqlite::params_from_iter(params2.iter()), |r| {
            Ok((
                r.get::<_, String>(0)?,
                ReplayMsg {
                    id: r.get::<_, i64>(1)?,
                    role: r.get::<_, Option<String>>(2)?.unwrap_or_else(|| "unknown".to_string()),
                    tool_name: r.get::<_, Option<String>>(3)?,
                    finish_reason: r.get::<_, Option<String>>(4)?,
                    content_head: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
                    tool_calls: r.get::<_, Option<String>>(6)?,
                    timestamp: r.get::<_, f64>(7)?,
                },
            ))
        }) {
            for (sid, msg) in rows.flatten() {
                recent.entry(sid).or_default().push(msg);
            }
        }
    }
    (counts, recent)
}

/// `round(total * msgs <= at / max(message_count, 1))`.
fn prorate(total: i64, msgs_at: i64, message_count: i64) -> i64 {
    if total <= 0 || msgs_at <= 0 {
        return 0;
    }
    let base = message_count.max(1) as f64;
    ((total as f64) * (msgs_at as f64) / base).round() as i64
}

// ---------------------------------------------------------------------------
// snapshot_at(at)
// ---------------------------------------------------------------------------

/// The parts of a rebuilt snapshot that are derivable from the two databases.
/// Filesystem/log-derived decoration (cron metadata, error log, event log) is
/// added by [`collect_snapshot_at`], which is why this type exists: the builder
/// below is pure and unit-testable with an in-memory database.
pub(crate) struct SnapshotAtParts {
    pub agents: Vec<AgentNode>,
    pub flows: Vec<AgentFlow>,
    pub kanban_tasks: Vec<KanbanTask>,
    pub stats: SystemStats,
    pub gateway: GatewayStatus,
}

fn empty_gateway() -> GatewayStatus {
    GatewayStatus {
        running: false,
        pid: None,
        version: None,
        active_agents: 0,
        updated_at: None,
        platforms: Vec::new(),
    }
}

/// Pure rebuild of the office at `at`.
///
/// Connections in, parts out: no filesystem, no process table, no host
/// metrics. `now` keeps a caller from asking for a moment that has not
/// happened yet. Unit tests drive this directly with `Connection::open_in_memory()`.
#[cfg_attr(not(test), allow(dead_code))]
pub(crate) fn build_snapshot_at(
    conn: &Connection,
    kanban: Option<&Connection>,
    at: f64,
    max_desks: usize,
    now: f64,
) -> SnapshotAtParts {
    build_snapshot_at_with_projects(conn, kanban, &[], at, max_desks, now)
}

/// [`build_snapshot_at`] plus the project list used to colour/park desks.
pub(crate) fn build_snapshot_at_with_projects(
    conn: &Connection,
    kanban: Option<&Connection>,
    projects: &[ProjectInfo],
    at: f64,
    max_desks: usize,
    now: f64,
) -> SnapshotAtParts {
    let now = if now.is_finite() && now > 0.0 {
        now
    } else {
        now_unix_secs()
    };
    let at = if at.is_finite() && at > 0.0 {
        at.min(now)
    } else {
        now
    };
    let desk_limit = max_desks.clamp(4, 24);

    let stats = replay_stats(conn, at);
    let mut agents: Vec<AgentNode> = Vec::new();

    {
        let cols = table_columns(conn, "sessions");
        let mcols = table_columns(conn, "messages");
        // Take headroom over the desk limit, then re-sort by the effective
        // (clamped) activity as of `at` before truncating.
        let rows = read_session_rows(&conn, &cols, at, None, (desk_limit * 4).max(24));
        let ids: Vec<String> = rows.iter().map(|r| r.id.clone()).collect();
        let (counts, recent) = read_messages_at(&conn, &mcols, &ids, at);

        for row in rows {
            let (msgs_at, tools_at) = counts.get(&row.id).copied().unwrap_or((0, 0));
            let recent_msgs = recent.get(&row.id).cloned().unwrap_or_default();
            let last = recent_msgs.first();
            // Activity as of `at`: the last message we can see, else the stored
            // value when it is already in the past, else the start of the
            // session (its later messages are invisible at `at`).
            let eff_last_activity = match last {
                Some(m) => m.timestamp,
                None if row.last_activity_at <= at => row.last_activity_at,
                None => row.started_at,
            }
            .min(at);
            let title = row.title.clone().unwrap_or_else(|| "Untitled task".to_string());
            let name = clean_agent_name(
                row.display_name.as_deref(),
                row.title.as_deref(),
                &row.source,
                &row.id,
            );
            let model = row.model.clone().unwrap_or_else(|| "unknown".to_string());
            let role = infer_role(&row.source, row.parent_session_id.as_deref(), &title);
            let (project_name, project_color) = infer_agent_project(
                &projects,
                row.cwd.as_deref(),
                row.display_name.as_deref(),
                &name,
            );

            let status = if row.ended_at.map(|e| e <= at).unwrap_or(false) {
                "completed"
            } else if last
                .map(|m| {
                    m.timestamp >= at - 120.0
                        && (m.role == "tool" || m.finish_reason.as_deref() == Some("tool_calls"))
                })
                .unwrap_or(false)
            {
                "tool_use"
            } else if last.map(|m| m.timestamp >= at - 120.0).unwrap_or(false) {
                "working"
            } else {
                "idle"
            };

            let latest_tool = last.and_then(|m| {
                m.tool_name
                    .clone()
                    .or_else(|| extract_tool_from_tool_calls_json(m.tool_calls.as_deref()))
            });
            let latest_preview = last
                .map(|m| {
                    if !m.content_head.trim().is_empty() {
                        truncate_str(&m.content_head, 110)
                    } else if let Some(ref t) = latest_tool {
                        format!("Calling tool: {}", t)
                    } else {
                        format!("({})", m.role)
                    }
                })
                .unwrap_or_default();

            let current_tool = if status == "tool_use" || status == "working" {
                latest_tool.clone()
            } else {
                None
            };
            let current_thought = if latest_preview.is_empty() {
                truncate_str(&title, 70)
            } else {
                latest_preview.clone()
            };

            let mut recent_steps: Vec<AgentStep> = recent_msgs
                .iter()
                .map(|m| {
                    let eff_tool = m
                        .tool_name
                        .clone()
                        .or_else(|| extract_tool_from_tool_calls_json(m.tool_calls.as_deref()));
                    let preview = if !m.content_head.trim().is_empty() {
                        truncate_str(&m.content_head, 110)
                    } else if let Some(ref t) = eff_tool {
                        format!("Calling tool: {}", t)
                    } else {
                        format!("({})", m.role)
                    };
                    AgentStep {
                        id: m.id,
                        role: m.role.clone(),
                        tool_name: eff_tool,
                        finish_reason: m.finish_reason.clone(),
                        preview,
                        timestamp: m.timestamp,
                    }
                })
                .collect();
            recent_steps.reverse();

            agents.push(AgentNode {
                id: row.id,
                name,
                channel: row.source,
                role,
                model,
                parent_session_id: row.parent_session_id,
                cwd: row.cwd,
                project_name,
                project_color,
                status: status.to_string(),
                current_tool,
                current_thought,
                title: truncate_str(&title, 80),
                message_count: msgs_at,
                tool_call_count: tools_at,
                input_tokens: prorate(row.input_tokens, msgs_at, row.message_count),
                output_tokens: prorate(row.output_tokens, msgs_at, row.message_count),
                started_at: row.started_at,
                last_activity_at: eff_last_activity,
                // Not reconstructable from a past moment — never fabricated.
                has_active_lease: false,
                // Set from the error log by `collect_snapshot_at`: the log is
                // filesystem state, not database state.
                has_error: false,
                last_error: None,
                active_processes: Vec::new(),
                recent_steps,
            });
        }
    }

    agents.sort_by(|a, b| {
        b.last_activity_at
            .partial_cmp(&a.last_activity_at)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    agents.truncate(desk_limit);

    let gateway = replay_gateway(empty_gateway(), &agents, at);

    // Flows: identical rules to the live snapshot, over the rebuilt roster.
    let mut flows: Vec<AgentFlow> = Vec::new();
    let seen: HashSet<&str> = agents.iter().map(|a| a.id.as_str()).collect();
    for agent in &agents {
        let active = matches!(agent.status.as_str(), "thinking" | "tool_use" | "working");
        if active {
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
        if let Some(ref parent) = agent.parent_session_id {
            if seen.contains(parent.as_str()) {
                flows.push(AgentFlow {
                    from_id: parent.clone(),
                    to_id: agent.id.clone(),
                    kind: "delegation".to_string(),
                    label: "handoff".to_string(),
                    active,
                });
            }
        }
    }

    SnapshotAtParts {
        agents,
        flows,
        kanban_tasks: kanban.map(|k| read_tasks_at(k, at)).unwrap_or_default(),
        stats,
        gateway,
    }
}

/// Rebuild the whole snapshot at `at`: fresh read-only connections + the
/// logs/cron metadata that live outside SQLite.
pub fn collect_snapshot_at(home: &Path, at: f64, max_desks: usize) -> LabSnapshot {
    let t0 = Instant::now();
    let now = now_unix_secs();
    let at = if at.is_finite() && at > 0.0 {
        at.min(now)
    } else {
        now
    };

    let db_path = home.join("state.db");
    let hermes_found = db_path.exists();
    let projects = read_projects(home);
    let cron_jobs = replay_cron_jobs(home, at);
    let (errors, error_by_session) = replay_errors(home, at);
    let (events, _) = replay_events(home, at);

    // Fresh handles per call: replay must never hold the shared cache state.
    let state_conn = if hermes_found {
        open_readonly_conn(&db_path)
    } else {
        None
    };
    let kanban_conn = open_readonly_conn(&home.join("kanban.db"));

    let mut parts = match state_conn.as_ref() {
        Some(conn) => build_snapshot_at_with_projects(
            conn,
            kanban_conn.as_ref(),
            &projects,
            at,
            max_desks,
            now,
        ),
        None => SnapshotAtParts {
            agents: Vec::new(),
            flows: Vec::new(),
            kanban_tasks: kanban_conn
                .as_ref()
                .map(|k| read_tasks_at(k, at))
                .unwrap_or_default(),
            stats: empty_system_stats(),
            gateway: empty_gateway(),
        },
    };

    // Error flags come from the log tail, so they are applied afterwards.
    for agent in parts.agents.iter_mut() {
        if let Some(summary) = error_by_session.get(&agent.id) {
            agent.has_error = true;
            agent.last_error = Some(summary.clone());
        }
    }

    // Gateway identity/version are metadata read from the live state file; the
    // activity verdict itself is replayed.
    let live_gateway = read_gateway_status(home);
    let mut gateway = parts.gateway;
    gateway.version = live_gateway.version;
    gateway.platforms = live_gateway.platforms;

    LabSnapshot {
        hermes_home: home.to_string_lossy().to_string(),
        hermes_found,
        gateway,
        // Placeholder only: nulled by `snapshot_to_json()`.
        host_metrics: HostMetrics {
            cpu_percent: 0.0,
            mem_used_mb: 0,
            mem_total_mb: 0,
            mem_percent: 0.0,
        },
        agents: parts.agents,
        flows: parts.flows,
        // No OS process table for a past moment.
        processes: Vec::new(),
        delegations: Vec::new(),
        kanban_tasks: parts.kanban_tasks,
        cron_jobs,
        projects,
        errors,
        events,
        stats: parts.stats,
        collected_at: at,
        collect_ms: Some(t0.elapsed().as_secs_f64() * 1000.0),
    }
}

/// `running` = activity in the 5 minutes before `at`; the PID belongs to the
/// live process and is never replayed.
fn replay_gateway(mut base: GatewayStatus, agents: &[AgentNode], at: f64) -> GatewayStatus {
    // An ended session is not "active": require a live status inside the
    // 5-minute window, not just a timestamp.
    base.running = agents.iter().any(|a| {
        matches!(a.status.as_str(), "thinking" | "tool_use" | "working")
            && a.last_activity_at <= at
            && a.last_activity_at >= at - 300.0
    });
    base.pid = None;
    base.active_agents = agents
        .iter()
        .filter(|a| matches!(a.status.as_str(), "thinking" | "tool_use" | "working"))
        .count() as u32;
    base
}

fn replay_stats(conn: &Connection, at: f64) -> SystemStats {
    let mut stats = empty_system_stats();
    let window_start = at - 86_400.0;
    if let Ok(row) = conn.query_row(
        "SELECT
            COUNT(*),
            COALESCE(SUM(COALESCE(message_count, 0)), 0),
            COALESCE(SUM(COALESCE(tool_call_count, 0)), 0),
            COALESCE(SUM(COALESCE(input_tokens, 0)), 0),
            COALESCE(SUM(COALESCE(output_tokens, 0)), 0),
            COALESCE(SUM(COALESCE(cache_read_tokens, 0)), 0),
            COALESCE(SUM(COALESCE(api_call_count, 0)), 0),
            COALESCE(SUM(CASE WHEN COALESCE(last_activity_at, started_at) >= ?2
                              THEN COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0) ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN COALESCE(last_activity_at, started_at) >= ?2
                              THEN COALESCE(tool_call_count, 0) ELSE 0 END), 0)
         FROM sessions
         WHERE COALESCE(hidden, 0) = 0
           AND COALESCE(last_activity_at, started_at) <= ?1",
        [at, window_start],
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
            COALESCE(NULLIF(TRIM(model), ''), 'unknown') AS mdl,
            COUNT(*),
            COALESCE(SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0)), 0),
            COALESCE(SUM(COALESCE(tool_call_count, 0)), 0)
         FROM sessions
         WHERE COALESCE(hidden, 0) = 0
           AND COALESCE(message_count, 0) > 0
           AND COALESCE(last_activity_at, started_at) >= ?1
           AND COALESCE(last_activity_at, started_at) <= ?2
         GROUP BY mdl
         ORDER BY 3 DESC
         LIMIT 5",
    ) {
        if let Ok(rows) = stmt.query_map([window_start, at], |r| {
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

/// Errors written at or before `at`, newest last, capped at 40.
fn replay_errors(home: &Path, at: f64) -> (Vec<ErrorAlert>, HashMap<String, String>) {
    let (alerts, _) = parse_error_logs(home);
    let mut timed: Vec<(f64, ErrorAlert)> = alerts
        .into_iter()
        .filter_map(|a| parse_log_ts(&a.timestamp).map(|t| (t, a)))
        .filter(|(t, _)| *t <= at)
        .collect();
    timed.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    if timed.len() > MAX_LOG_ITEMS {
        timed.drain(..timed.len() - MAX_LOG_ITEMS);
    }
    let mut by_session: HashMap<String, (f64, String)> = HashMap::new();
    for (ts, alert) in &timed {
        if let Some(ref sid) = alert.session_id {
            let entry = by_session.entry(sid.clone()).or_insert((*ts, alert.summary.clone()));
            if *ts >= entry.0 {
                *entry = (*ts, alert.summary.clone());
            }
        }
    }
    (
        timed.into_iter().map(|(_, a)| a).collect(),
        by_session
            .into_iter()
            .map(|(sid, (_, summary))| (sid, summary))
            .collect(),
    )
}

/// Log events at or before `at`, newest last, capped at 40.
fn replay_events(home: &Path, at: f64) -> (Vec<LiveLogEvent>, HashMap<String, String>) {
    let (events, latest, _) = parse_agent_logs(home);
    let mut timed: Vec<(f64, LiveLogEvent)> = events
        .into_iter()
        .filter_map(|e| parse_log_ts(&e.timestamp).map(|t| (t, e)))
        .filter(|(t, _)| *t <= at)
        .collect();
    timed.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    if timed.len() > MAX_LOG_ITEMS {
        timed.drain(..timed.len() - MAX_LOG_ITEMS);
    }
    let latest_kind: HashMap<String, String> = latest
        .into_iter()
        .filter(|(_, (kind, _, _))| !kind.is_empty())
        .map(|(sid, (kind, _, _))| (sid, kind))
        .collect();
    (timed.into_iter().map(|(_, e)| e).collect(), latest_kind)
}

/// Cron metadata as it stood at `at`: a run scheduled after `at` is dropped,
/// and `next_run_at` is meaningless in the past.
fn replay_cron_jobs(home: &Path, at: f64) -> Vec<CronJobInfo> {
    read_cron_jobs(home)
        .into_iter()
        .map(|mut job| {
            let last_run = job
                .last_run_at
                .as_deref()
                .and_then(parse_log_ts)
                .filter(|t| *t <= at);
            if last_run.is_none() {
                job.last_run_at = None;
                job.last_status = None;
                job.last_error = None;
            }
            job.next_run_at = None;
            job
        })
        .collect()
}

/// Tasks as they stood at `at`: created after `at` are gone, status is derived
/// from the timestamps, ordering matches the live snapshot. Pure: the caller
/// owns the `kanban.db` connection, so tests can pass an in-memory database.
fn read_tasks_at(conn: &Connection, at: f64) -> Vec<KanbanTask> {
    let mut tasks: Vec<KanbanTask> = Vec::new();
    let sql = "
        SELECT id, title, status, COALESCE(priority, 0), assignee, session_id,
               worker_pid, created_at, started_at, completed_at, last_failure_error
        FROM tasks
        ORDER BY created_at DESC
        LIMIT 200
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

    let at_i = at.floor() as i64;
    let layered: Vec<(u8, i64, KanbanTask)> = tasks
        .into_iter()
        .filter(|t| t.created_at <= at_i)
        .map(|mut t| {
            let completed = t.completed_at.map(|c| c <= at_i).unwrap_or(false);
            let started = t.started_at.map(|s| s <= at_i).unwrap_or(false);
            if completed {
                t.status = "done".to_string();
            } else if started {
                t.status = "in_progress".to_string();
            } else if t.completed_at.is_none() && t.started_at.is_none() {
                // No milestones recorded: keep whatever the card says.
            } else {
                t.status = "todo".to_string();
            }
            let rank = match t.status.as_str() {
                "in_progress" | "running" => 0u8,
                "blocked" => 1,
                "todo" => 2,
                _ => 3,
            };
            let stamp = t.started_at.unwrap_or(t.created_at);
            (rank, stamp, t)
        })
        .collect();

    let mut layered = layered;
    layered.sort_by(|a, b| a.0.cmp(&b.0).then(b.1.cmp(&a.1)));
    layered.into_iter().take(24).map(|(_, _, t)| t).collect()
}

// ---------------------------------------------------------------------------
// timeline
// ---------------------------------------------------------------------------

#[derive(Default, Clone, Copy)]
struct SpanAgg {
    messages: i64,
    tool_calls: i64,
    tokens: i64,
}

/// Timeline data derived purely from `state.db`: dense minute buckets, the
/// sessions active inside the window, and their start/end markers.
pub(crate) struct TimelineParts {
    pub minutes: Vec<ReplayMinute>,
    pub sessions: Vec<ReplaySessionSpan>,
    pub session_markers: Vec<ReplayMarker>,
}

/// Dense grid of zeroed buckets, one per minute in the window.
fn empty_minutes(start_min: f64, count: usize) -> Vec<ReplayMinute> {
    (0..count)
        .map(|i| ReplayMinute {
            ts: start_min + (i as f64) * 60.0,
            messages: 0,
            tool_calls: 0,
            errors: 0,
            active_sessions: 0,
            tokens: 0,
        })
        .collect()
}

/// Pure minute-bucket builder: a `state.db` connection in, buckets + spans out.
/// Tests drive this with `Connection::open_in_memory()`.
#[cfg_attr(not(test), allow(dead_code))]
pub(crate) fn build_timeline_at(conn: &Connection, from_ts: f64, to_ts: f64) -> TimelineParts {
    build_timeline_at_with_projects(conn, &[], from_ts, to_ts)
}

/// [`build_timeline_at`] plus the project list used to label spans.
pub(crate) fn build_timeline_at_with_projects(
    conn: &Connection,
    projects: &[ProjectInfo],
    from_ts: f64,
    to_ts: f64,
) -> TimelineParts {
    let start_min = (from_ts / 60.0).floor() * 60.0;
    let count = (((to_ts - start_min) / 60.0).floor() as usize + 1)
        .clamp(1, MAX_MINUTES);
    let bucket0 = (start_min / 60.0) as i64;
    let mut minutes = empty_minutes(start_min, count);

    let mut markers: Vec<ReplayMarker> = Vec::new();
    let mut spans: Vec<ReplaySessionSpan> = Vec::new();
    let mut span_aggs: HashMap<String, SpanAgg> = HashMap::new();
    let mut bucket_sessions: HashMap<usize, HashSet<String>> = HashMap::new();

    // session id -> (lifetime tokens, lifetime message_count) for proration.
    let mut session_totals: HashMap<String, (i64, i64)> = HashMap::new();

    {
        let cols = table_columns(conn, "sessions");
        let rows = read_session_rows(&conn, &cols, to_ts, Some(start_min), 200);
        for row in rows {
            let name = clean_agent_name(
                row.display_name.as_deref(),
                row.title.as_deref(),
                &row.source,
                &row.id,
            );
            let (project_name, _) = infer_agent_project(
                &projects,
                row.cwd.as_deref(),
                row.display_name.as_deref(),
                &name,
            );
            if row.started_at >= start_min && row.started_at <= to_ts {
                markers.push(ReplayMarker {
                    ts: row.started_at,
                    kind: "session_start".to_string(),
                    label: truncate_str(&name, 60),
                    session_id: Some(row.id.clone()),
                });
            }
            if let Some(ended) = row.ended_at {
                if ended >= start_min && ended <= to_ts {
                    markers.push(ReplayMarker {
                        ts: ended,
                        kind: "session_end".to_string(),
                        label: truncate_str(&name, 60),
                        session_id: Some(row.id.clone()),
                    });
                }
            }
            session_totals.insert(
                row.id.clone(),
                (
                    row.input_tokens.saturating_add(row.output_tokens),
                    row.message_count,
                ),
            );
            span_aggs.insert(row.id.clone(), SpanAgg::default());
            spans.push(ReplaySessionSpan {
                id: row.id,
                name,
                model: row.model.unwrap_or_else(|| "unknown".to_string()),
                project_name,
                started_at: row.started_at,
                last_activity_at: row.last_activity_at.min(to_ts),
                ended_at: row.ended_at,
                messages: 0,
                tool_calls: 0,
                tokens: 0,
            });
        }

        // ONE grouped query for the whole window (never one per minute).
        let mcols = table_columns(&conn, "messages");
        let msg_sql = format!(
            "SELECT session_id, CAST(timestamp / 60 AS INTEGER) AS m, COUNT(*),
                    SUM(CASE WHEN {} = 'tool' OR ({} IS NOT NULL AND {} <> '') THEN 1 ELSE 0 END)
             FROM messages
             WHERE timestamp >= ?1 AND timestamp <= ?2
             GROUP BY session_id, m",
            raw_col(&mcols, "role", "''"),
            raw_col(&mcols, "tool_name", "NULL"),
            raw_col(&mcols, "tool_name", "NULL"),
        );
        if let Ok(mut stmt) = conn.prepare(&msg_sql) {
            if let Ok(rows) = stmt.query_map([start_min, to_ts], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, i64>(2)?,
                    r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                ))
            }) {
                for (sid, minute, msgs, tools) in rows.flatten() {
                    let idx = minute - bucket0;
                    if idx < 0 || idx >= count as i64 {
                        continue;
                    }
                    let idx = idx as usize;
                    minutes[idx].messages += msgs;
                    minutes[idx].tool_calls += tools;
                    bucket_sessions.entry(idx).or_default().insert(sid.clone());

                    let agg = span_aggs.entry(sid.clone()).or_default();
                    agg.messages += msgs;
                    agg.tool_calls += tools;
                    if let Some((total, lifetime)) = session_totals.get(&sid) {
                        let tokens = prorate(*total, msgs, *lifetime);
                        minutes[idx].tokens += tokens;
                        agg.tokens += tokens;
                    }
                }
            }
        }
    }

    for span in spans.iter_mut() {
        if let Some(agg) = span_aggs.get(&span.id) {
            span.messages = agg.messages;
            span.tool_calls = agg.tool_calls;
            span.tokens = agg.tokens;
        }
    }

    for (idx, sessions) in bucket_sessions {
        if let Some(minute) = minutes.get_mut(idx) {
            minute.active_sessions = sessions.len() as i64;
        }
    }

    TimelineParts {
        minutes,
        sessions: spans,
        session_markers: markers,
    }
}

/// Digest roll-up over the built minutes plus the two counters that come from
/// outside the database (kanban cards, cron log lines). Pure: the timeline
/// builder and the tests share it.
pub(crate) fn digest_for(
    minutes: &[ReplayMinute],
    sessions: i64,
    cards_done: i64,
    cron_runs: i64,
) -> ReplayDigest {
    ReplayDigest {
        sessions,
        active_minutes: minutes
            .iter()
            .filter(|m| m.messages > 0 || m.tool_calls > 0 || m.errors > 0)
            .count() as i64,
        messages: minutes.iter().map(|m| m.messages).sum(),
        tool_calls: minutes.iter().map(|m| m.tool_calls).sum(),
        tokens: minutes.iter().map(|m| m.tokens).sum(),
        cards_done,
        cron_runs,
        errors: minutes.iter().map(|m| m.errors).sum(),
        busiest_minute_ts: minutes
            .iter()
            .max_by_key(|m| m.messages + m.tool_calls)
            .filter(|m| m.messages + m.tool_calls > 0)
            .map(|m| m.ts)
            .unwrap_or(0.0),
    }
}

/// Timeline for a real Hermes home: the pure parts plus the log tail, kanban
/// cards and cron metadata that live outside `state.db`.
fn build_timeline(home: &Path, from_ts: f64, to_ts: f64) -> LabTimeline {
    let start_min = (from_ts / 60.0).floor() * 60.0;
    let count = (((to_ts - start_min) / 60.0).floor() as usize + 1)
        .clamp(1, MAX_MINUTES);
    let bucket0 = (start_min / 60.0) as i64;
    let projects = read_projects(home);
    let (mut minutes, spans, mut markers) = match open_readonly_conn(&home.join("state.db")) {
        Some(conn) => {
            let parts = build_timeline_at_with_projects(&conn, &projects, from_ts, to_ts);
            (parts.minutes, parts.sessions, parts.session_markers)
        }
        None => (empty_minutes(start_min, count), Vec::new(), Vec::new()),
    };

    // Errors (log tail) bucketed into the same minutes + markers.
    let (alerts, _) = parse_error_logs(home);
    for alert in alerts {
        let Some(ts) = parse_log_ts(&alert.timestamp) else {
            continue;
        };
        if ts < start_min || ts > to_ts {
            continue;
        }
        let idx = ((ts / 60.0).floor() as i64 - bucket0).clamp(0, count as i64 - 1) as usize;
        minutes[idx].errors += 1;
        markers.push(ReplayMarker {
            ts,
            kind: "error".to_string(),
            label: alert.summary,
            session_id: alert.session_id,
        });
    }

    // Kanban markers + cards done in the window.
    let mut cards_done = 0i64;
    if let Some(conn) = open_readonly_conn(&home.join("kanban.db")) {
        if let Ok(mut stmt) = conn.prepare(
            "SELECT title, created_at, started_at, completed_at, session_id FROM tasks
             WHERE COALESCE(created_at, 0) <= ?1 LIMIT 400",
        ) {
            if let Ok(rows) = stmt.query_map([to_ts.floor() as i64], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<i64>>(1)?.unwrap_or(0),
                    r.get::<_, Option<i64>>(2)?,
                    r.get::<_, Option<i64>>(3)?,
                    r.get::<_, Option<String>>(4)?,
                ))
            }) {
                for (title, _created, started, completed, session_id) in rows.flatten() {
                    let label = truncate_str(&title, 60);
                    if let Some(started) = started {
                        let ts = started as f64;
                        if ts >= start_min && ts <= to_ts {
                            markers.push(ReplayMarker {
                                ts,
                                kind: "card_started".to_string(),
                                label: label.clone(),
                                session_id: session_id.clone(),
                            });
                        }
                    }
                    if let Some(completed) = completed {
                        let ts = completed as f64;
                        if ts >= start_min && ts <= to_ts {
                            cards_done += 1;
                            markers.push(ReplayMarker {
                                ts,
                                kind: "card_done".to_string(),
                                label,
                                session_id: session_id.clone(),
                            });
                        }
                    }
                }
            }
        }
    }

    // Cron runs: the last recorded run only, when it falls inside the window.
    let mut cron_runs = 0i64;
    for job in read_cron_jobs(home) {
        let Some(ts) = job.last_run_at.as_deref().and_then(parse_log_ts) else {
            continue;
        };
        if ts >= start_min && ts <= to_ts {
            cron_runs += 1;
            markers.push(ReplayMarker {
                ts,
                kind: "cron_run".to_string(),
                label: truncate_str(&job.name, 60),
                session_id: None,
            });
        }
    }

    markers.sort_by(|a, b| a.ts.partial_cmp(&b.ts).unwrap_or(std::cmp::Ordering::Equal));
    if markers.len() > MAX_MARKERS {
        markers.drain(..markers.len() - MAX_MARKERS);
    }

    let digest = digest_for(&minutes, spans.len() as i64, cards_done, cron_runs);

    LabTimeline {
        from_ts: start_min,
        to_ts,
        minutes,
        markers,
        sessions: spans,
        digest,
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// Fixed "now" for the fixture; everything is expressed relative to it.
    const T: f64 = 1_700_000_000.0;

    struct TempHome {
        path: std::path::PathBuf,
    }

    impl TempHome {
        fn new(tag: &str) -> Self {
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let path = std::env::temp_dir().join(format!(
                "hermes-replay-{}-{}-{}",
                tag,
                std::process::id(),
                nanos
            ));
            fs::create_dir_all(&path).expect("create temp home");
            TempHome { path }
        }
    }

    impl Drop for TempHome {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn seed_state_db(home: &Path) {
        let conn = Connection::open(home.join("state.db")).expect("open state.db");
        conn.execute_batch(
            "CREATE TABLE sessions (
                id TEXT PRIMARY KEY, source TEXT, display_name TEXT, title TEXT, model TEXT,
                parent_session_id TEXT, cwd TEXT, started_at REAL, ended_at REAL,
                last_activity_at REAL, message_count INTEGER, tool_call_count INTEGER,
                input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
                api_call_count INTEGER, hidden INTEGER DEFAULT 0
             );
             CREATE TABLE messages (
                id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT,
                tool_calls TEXT, tool_name TEXT, finish_reason TEXT, timestamp REAL
             );",
        )
        .expect("schema");

        let insert_session = "INSERT INTO sessions (id, source, display_name, title, model, parent_session_id,
                cwd, started_at, ended_at, last_activity_at, message_count, tool_call_count,
                input_tokens, output_tokens, hidden)
             VALUES (?1, 'cli', ?2, ?2, 'test-model', NULL, 'C:/tmp/proj', ?3, ?4, ?5, ?6, 0, ?7, ?8, 0)";
        // Not started yet at T: must never appear.
        conn.execute(
            insert_session,
            rusqlite::params!["future", "Future work", T + 60.0, None::<f64>, T + 120.0, 5i64, 100i64, 50i64],
        )
        .unwrap();
        // Running at T, last message 30s ago, not a tool call -> "working".
        conn.execute(
            insert_session,
            rusqlite::params!["running", "Live work", T - 600.0, None::<f64>, T - 30.0, 2i64, 1000i64, 500i64],
        )
        .unwrap();
        // Ended before T -> "completed".
        conn.execute(
            insert_session,
            rusqlite::params!["done", "Finished work", T - 5000.0, Some(T - 60.0), T - 60.0, 1i64, 400i64, 200i64],
        )
        .unwrap();

        let insert_msg = "INSERT INTO messages (session_id, role, content, tool_calls, tool_name, finish_reason, timestamp)
             VALUES (?1, ?2, ?3, NULL, ?4, ?5, ?6)";
        conn.execute(
            insert_msg,
            rusqlite::params!["running", "user", "please do the thing", None::<String>, None::<String>, T - 50.0],
        )
        .unwrap();
        conn.execute(
            insert_msg,
            rusqlite::params!["running", "assistant", "doing it now", None::<String>, None::<String>, T - 30.0],
        )
        .unwrap();
        conn.execute(
            insert_msg,
            rusqlite::params!["done", "assistant", "all finished", None::<String>, Some("stop"), T - 100.0],
        )
        .unwrap();
        // Future session already has a message, but it is after T.
        conn.execute(
            insert_msg,
            rusqlite::params!["future", "user", "later", None::<String>, None::<String>, T + 90.0],
        )
        .unwrap();
    }

    fn seed_kanban_db(home: &Path) {
        let conn = Connection::open(home.join("kanban.db")).expect("open kanban.db");
        conn.execute_batch(
            "CREATE TABLE tasks (
                id TEXT PRIMARY KEY, title TEXT, status TEXT, priority INTEGER, assignee TEXT,
                session_id TEXT, worker_pid INTEGER, created_at INTEGER, started_at INTEGER,
                completed_at INTEGER, last_failure_error TEXT
             );",
        )
        .expect("schema");
        let insert = "INSERT INTO tasks (id, title, status, priority, assignee, session_id,
                worker_pid, created_at, started_at, completed_at, last_failure_error)
             VALUES (?1, ?2, ?3, 1, NULL, NULL, NULL, ?4, ?5, ?6, NULL)";
        // Created after T: must be dropped.
        conn.execute(
            insert,
            rusqlite::params!["task_future", "Future card", "todo", (T + 120.0) as i64, None::<i64>, None::<i64>],
        )
        .unwrap();
        // Completed before T: status must be derived as "done".
        conn.execute(
            insert,
            rusqlite::params![
                "task_done",
                "Finished card",
                "in_progress",
                (T - 1000.0) as i64,
                Some((T - 900.0) as i64),
                Some((T - 200.0) as i64)
            ],
        )
        .unwrap();
        // Created before T, still open: derived as "todo".
        conn.execute(
            insert,
            rusqlite::params!["task_open", "Open card", "todo", (T - 800.0) as i64, None::<i64>, None::<i64>],
        )
        .unwrap();
    }

    fn fixture(tag: &str) -> TempHome {
        let home = TempHome::new(tag);
        seed_state_db(&home.path);
        seed_kanban_db(&home.path);
        home
    }

    // -----------------------------------------------------------------------
    // In-memory fixtures for the pure builders (`build_snapshot_at`,
    // `build_timeline_at`, `digest_for`). No temp files, no filesystem.
    // -----------------------------------------------------------------------

    const MEM_SESSIONS_DDL: &str = "
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY,
            source TEXT,
            display_name TEXT,
            title TEXT,
            model TEXT,
            parent_session_id TEXT,
            cwd TEXT,
            started_at REAL,
            ended_at REAL,
            last_activity_at REAL,
            message_count INTEGER DEFAULT 0,
            tool_call_count INTEGER DEFAULT 0,
            input_tokens INTEGER DEFAULT 0,
            output_tokens INTEGER DEFAULT 0,
            cache_read_tokens INTEGER DEFAULT 0,
            api_call_count INTEGER DEFAULT 0,
            hidden INTEGER DEFAULT 0
        );
        CREATE TABLE messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT,
            role TEXT,
            content TEXT,
            tool_name TEXT,
            tool_calls TEXT,
            finish_reason TEXT,
            timestamp REAL
        );
    ";

    const MEM_TASKS_DDL: &str = "
        CREATE TABLE tasks (
            id TEXT PRIMARY KEY,
            title TEXT,
            status TEXT,
            priority INTEGER,
            assignee TEXT,
            session_id TEXT,
            worker_pid INTEGER,
            created_at INTEGER,
            started_at INTEGER,
            completed_at INTEGER,
            last_failure_error TEXT
        );
    ";

    fn mem_state_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory state.db");
        conn.execute_batch(MEM_SESSIONS_DDL).expect("state schema");
        conn
    }

    fn mem_kanban_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory kanban.db");
        conn.execute_batch(MEM_TASKS_DDL).expect("kanban schema");
        conn
    }

    fn mem_session(
        conn: &Connection,
        id: &str,
        started_at: f64,
        ended_at: Option<f64>,
        last_activity_at: f64,
        message_count: i64,
        input_tokens: i64,
        output_tokens: i64,
    ) {
        conn.execute(
            "INSERT INTO sessions (id, source, display_name, title, model, cwd,
                                   started_at, ended_at, last_activity_at, message_count,
                                   tool_call_count, input_tokens, output_tokens, hidden)
             VALUES (?1, 'cli', NULL, ?2, 'test-model', 'D:/proj/demo',
                     ?3, ?4, ?5, ?6, 1, ?7, ?8, 0)",
            rusqlite::params![id, format!("task {}", id), started_at, ended_at, last_activity_at, message_count, input_tokens, output_tokens],
        )
        .expect("insert mem session");
    }

    fn mem_message(conn: &Connection, session_id: &str, role: &str, ts: f64, tool: Option<&str>) {
        conn.execute(
            "INSERT INTO messages (session_id, role, content, tool_name, finish_reason, timestamp)
             VALUES (?1, ?2, ?3, ?4, NULL, ?5)",
            rusqlite::params![session_id, role, format!("{} says hi", role), tool, ts],
        )
        .expect("insert mem message");
    }

    /// `s_done` ended before T, `s_live` is running at T with one message AFTER
    /// T, `s_future` starts after T. All three share the T replay point.
    fn mem_snapshot_fixture() -> (Connection, Connection) {
        let conn = mem_state_db();
        mem_session(&conn, "s_done", T - 900.0, Some(T - 300.0), T - 300.0, 2, 100, 50);
        mem_message(&conn, "s_done", "user", T - 800.0, None);
        mem_message(&conn, "s_done", "assistant", T - 400.0, None);

        mem_session(&conn, "s_live", T - 900.0, None, T - 30.0, 3, 1000, 500);
        mem_message(&conn, "s_live", "user", T - 800.0, None);
        mem_message(&conn, "s_live", "tool", T - 40.0, Some("read_file"));
        mem_message(&conn, "s_live", "assistant", T + 60.0, None); // after T

        mem_session(&conn, "s_future", T + 300.0, None, T + 300.0, 1, 10, 10);
        mem_message(&conn, "s_future", "user", T + 300.0, None);

        let kanban = mem_kanban_db();
        // created after T -> must not exist at T
        kanban
            .execute(
                "INSERT INTO tasks (id, title, status, priority, created_at, started_at, completed_at)
                 VALUES ('t_future', 'future card', 'todo', 1, ?1, NULL, NULL)",
                rusqlite::params![(T + 100.0) as i64],
            )
            .unwrap();
        // completed before T -> done
        kanban
            .execute(
                "INSERT INTO tasks (id, title, status, priority, created_at, started_at, completed_at)
                 VALUES ('t_done', 'done card', 'running', 1, ?1, ?2, ?3)",
                rusqlite::params![(T - 1000.0) as i64, (T - 900.0) as i64, (T - 200.0) as i64],
            )
            .unwrap();
        // started before T, never completed -> in_progress
        kanban
            .execute(
                "INSERT INTO tasks (id, title, status, priority, created_at, started_at, completed_at)
                 VALUES ('t_open', 'open card', 'running', 2, ?1, ?2, NULL)",
                rusqlite::params![(T - 1000.0) as i64, (T - 500.0) as i64],
            )
            .unwrap();
        (conn, kanban)
    }

    fn mem_parts_at(at: f64) -> SnapshotAtParts {
        let (conn, kanban) = mem_snapshot_fixture();
        build_snapshot_at(&conn, Some(&kanban), at, 12, at + 1000.0)
    }

    #[test]
    fn session_started_after_replay_point_has_no_desk() {
        let parts = mem_parts_at(T);
        assert!(
            !parts.agents.iter().any(|a| a.id == "s_future"),
            "a session that had not started at T must not appear"
        );
        let ids: Vec<&str> = parts.agents.iter().map(|a| a.id.as_str()).collect();
        assert!(ids.contains(&"s_live"), "the session running at T must appear");
        assert!(ids.contains(&"s_done"), "the session that ran before T must appear");
    }

    #[test]
    fn running_session_counts_only_messages_up_to_the_replay_point() {
        let parts = mem_parts_at(T);
        let agent = parts
            .agents
            .iter()
            .find(|a| a.id == "s_live")
            .expect("session running at T has a desk");
        assert!(
            matches!(
                agent.status.as_str(),
                "working" | "tool_use" | "idle" | "thinking"
            ),
            "unexpected status {}",
            agent.status
        );
        // Three messages exist, only the two before T may be counted.
        assert_eq!(agent.message_count, 2, "count must stop at the replay point");
        assert_eq!(agent.tool_call_count, 1);
        assert!(
            agent.recent_steps.iter().all(|s| s.timestamp <= T),
            "no step after the replay point may leak in"
        );
        // Prorated, never the full lifetime total.
        assert!(agent.input_tokens > 0 && agent.input_tokens < 1000);
        assert!(agent.output_tokens > 0 && agent.output_tokens < 500);
        assert!(!agent.has_active_lease, "replay never claims a live lease");
        assert!(agent.active_processes.is_empty());
    }

    #[test]
    fn session_ended_before_replay_point_is_completed() {
        let parts = mem_parts_at(T);
        let agent = parts
            .agents
            .iter()
            .find(|a| a.id == "s_done")
            .expect("recently finished session has a desk");
        assert_eq!(agent.status, "completed");
        // Earlier in its life it was still running: same session, other verdict.
        let earlier = mem_parts_at(T - 600.0);
        let earlier_agent = earlier
            .agents
            .iter()
            .find(|a| a.id == "s_done")
            .expect("session existed at the earlier point");
        assert_ne!(earlier_agent.status, "completed");
    }

    #[test]
    fn kanban_tasks_respect_the_replay_point() {
        let parts = mem_parts_at(T);
        let ids: Vec<&str> = parts.kanban_tasks.iter().map(|t| t.id.as_str()).collect();
        assert!(!ids.contains(&"t_future"), "card created after T is excluded");
        let done = parts
            .kanban_tasks
            .iter()
            .find(|t| t.id == "t_done")
            .expect("card completed before T is present");
        assert_eq!(done.status, "done");
        let open = parts
            .kanban_tasks
            .iter()
            .find(|t| t.id == "t_open")
            .expect("card started before T is present");
        assert_eq!(open.status, "in_progress");
        assert!(parts.kanban_tasks.iter().all(|t| t.worker_pid.is_none()));
    }

    #[test]
    fn timeline_buckets_two_messages_in_one_minute_and_digest_totals_match() {
        let conn = mem_state_db();
        let from = T - 300.0;
        let to = T + 300.0;
        mem_session(&conn, "s_1", T - 900.0, Some(T + 300.0), T + 20.0, 2, 300, 100);
        mem_message(&conn, "s_1", "user", T + 10.0, None);
        mem_message(&conn, "s_1", "assistant", T + 20.0, Some("write_file"));
        // Outside the window: must not be counted anywhere.
        mem_message(&conn, "s_1", "user", T + 400.0, None);

        let parts = build_timeline_at(&conn, from, to);
        assert_eq!(parts.minutes.len(), 11, "one bucket per minute in the window");

        // Both messages fall in the same clock minute -> one bucket with 2.
        let t_bucket = (T / 60.0).floor() * 60.0;
        let bucket = parts
            .minutes
            .iter()
            .find(|m| m.ts == t_bucket)
            .expect("bucket covering T exists");
        assert_eq!(bucket.messages, 2, "both messages share the minute bucket");
        assert_eq!(bucket.tool_calls, 1);
        assert_eq!(bucket.active_sessions, 1);
        assert!(
            parts
                .minutes
                .iter()
                .filter(|m| m.ts != t_bucket)
                .all(|m| m.messages == 0),
            "no other bucket may hold messages"
        );

        let digest = digest_for(&parts.minutes, parts.sessions.len() as i64, 3, 1);
        let summed: i64 = parts.minutes.iter().map(|m| m.messages).sum();
        assert_eq!(digest.messages, 2);
        assert_eq!(digest.messages, summed, "digest must match the buckets");
        assert_eq!(digest.tool_calls, 1);
        assert_eq!(digest.active_minutes, 1);
        assert_eq!(digest.sessions, 1);
        assert_eq!(digest.cards_done, 3);
        assert_eq!(digest.cron_runs, 1);
        assert_eq!(digest.tokens, parts.sessions[0].tokens);
        assert_eq!(digest.busiest_minute_ts, t_bucket);

        // A window that closes before the messages carries no activity.
        let earlier = build_timeline_at(&conn, from, T);
        assert!(earlier.minutes.iter().all(|m| m.messages == 0));
    }

    #[test]
    fn snapshot_at_rebuilds_sessions_and_cards() {
        let home = fixture("snapshot");
        let snap = collect_snapshot_at(&home.path, T, 12);

        // Session that had not started at T is absent.
        assert!(
            snap.agents.iter().all(|a| a.id != "future"),
            "future session leaked into the replay"
        );
        assert_eq!(snap.agents.len(), 2, "expected exactly the two live-at-T sessions");

        let running = snap
            .agents
            .iter()
            .find(|a| a.id == "running")
            .expect("running session present");
        assert_eq!(running.status, "working");
        assert!(!running.has_active_lease);
        assert!(running.active_processes.is_empty());
        assert_eq!(running.message_count, 2);
        // 1500 lifetime tokens * 2 of 2 messages -> fully prorated.
        assert_eq!(running.input_tokens, 1000);
        assert_eq!(running.output_tokens, 500);

        let done = snap
            .agents
            .iter()
            .find(|a| a.id == "done")
            .expect("completed session present");
        assert_eq!(done.status, "completed");
        assert!(!done.has_active_lease);

        // Gateway: activity in the last 5 minutes -> running, no PID invented.
        assert!(snap.gateway.running);
        assert!(snap.gateway.pid.is_none());
        assert_eq!(snap.gateway.active_agents, 1);

        // Kanban: future card dropped, completed card -> done.
        assert!(snap.kanban_tasks.iter().all(|t| t.id != "task_future"));
        let done_card = snap
            .kanban_tasks
            .iter()
            .find(|t| t.id == "task_done")
            .expect("completed card present");
        assert_eq!(done_card.status, "done");
        let open_card = snap
            .kanban_tasks
            .iter()
            .find(|t| t.id == "task_open")
            .expect("open card present");
        assert_eq!(open_card.status, "todo");

        assert_eq!(snap.collected_at, T);
        assert!(snap.processes.is_empty());
        assert!(snap.cron_jobs.iter().all(|j| j.next_run_at.is_none()));
    }

    #[test]
    fn snapshot_at_does_not_invent_host_metrics() {
        let home = fixture("json");
        let value = snapshot_to_json(collect_snapshot_at(&home.path, T, 12));
        assert!(value.get("host_metrics").expect("key present").is_null());
        assert_eq!(value.get("collected_at").and_then(|v| v.as_f64()), Some(T));
    }

    /// The wire contract the frontend (`src/types/hermes.ts`) codes against.
    #[test]
    fn timeline_serializes_with_the_contracted_field_names() {
        let home = fixture("json-timeline");
        let timeline = build_timeline(&home.path, T - 3600.0, T);
        let value = serde_json::to_value(&timeline).expect("timeline serializes");

        for key in ["from_ts", "to_ts", "minutes", "markers", "sessions", "digest"] {
            assert!(value.get(key).is_some(), "LabTimeline is missing `{}`", key);
        }
        for key in [
            "sessions",
            "active_minutes",
            "messages",
            "tool_calls",
            "tokens",
            "cards_done",
            "cron_runs",
            "errors",
            "busiest_minute_ts",
        ] {
            assert!(
                value["digest"].get(key).is_some(),
                "ReplayDigest is missing `{}`",
                key
            );
        }
        for key in ["ts", "messages", "tool_calls", "errors", "active_sessions", "tokens"] {
            assert!(
                value["minutes"][0].get(key).is_some(),
                "ReplayMinute is missing `{}`",
                key
            );
        }
        for key in ["id", "name", "model", "project_name", "started_at", "last_activity_at", "ended_at", "messages", "tool_calls", "tokens"] {
            assert!(
                value["sessions"][0].get(key).is_some(),
                "ReplaySessionSpan is missing `{}`",
                key
            );
        }
        for marker in value["markers"].as_array().expect("markers array") {
            for key in ["ts", "kind", "label", "session_id"] {
                assert!(marker.get(key).is_some(), "ReplayMarker is missing `{}`", key);
            }
            let kind = marker["kind"].as_str().expect("kind is a string");
            assert!(
                matches!(
                    kind,
                    "session_start"
                        | "session_end"
                        | "card_done"
                        | "card_started"
                        | "cron_run"
                        | "error"
                ),
                "unexpected marker kind {kind}"
            );
        }
    }

    /// Opt-in (`HERMES_REPLAY_SMOKE=1`): runs the real queries against the
    /// machine's Hermes home to catch schema drift the fixture wouldn't.
    #[test]
    fn real_home_smoke() {
        if std::env::var("HERMES_REPLAY_SMOKE").is_err() {
            return;
        }
        let home = resolve_hermes_home();
        let now = now_unix_secs();
        let started = Instant::now();
        let timeline = build_timeline(&home, now - 86_400.0, now);
        let elapsed = started.elapsed();
        println!(
            "home={} minutes={} spans={} markers={} digest={:?} elapsed_ms={:.1}",
            home.display(),
            timeline.minutes.len(),
            timeline.sessions.len(),
            timeline.markers.len(),
            timeline.digest,
            elapsed.as_secs_f64() * 1000.0
        );
        let snap = collect_snapshot_at(&home, now - 600.0, 12);
        println!(
            "snapshot_at(-10m): agents={} running={} active={} tasks={} errors={} events={} stats.sessions={} stats.msgs={} tokens={}",
            snap.agents.len(),
            snap.gateway.running,
            snap.gateway.active_agents,
            snap.kanban_tasks.len(),
            snap.errors.len(),
            snap.events.len(),
            snap.stats.total_sessions,
            snap.stats.total_messages,
            snap.stats.today_tokens
        );
        for a in snap.agents.iter().take(4) {
            println!(
                "  agent {} status={} msgs={} tools={} tok={} lease={} procs={} last={:.0}",
                a.name, a.status, a.message_count, a.tool_call_count, a.input_tokens + a.output_tokens,
                a.has_active_lease, a.active_processes.len(), a.last_activity_at
            );
        }
        assert!(timeline.minutes.len() > 1400, "24h should be ~1440 buckets");
        assert!(timeline.digest.messages > 0, "real home had activity today");
    }

    #[test]
    fn timeline_has_one_bucket_per_minute_and_prorates_tokens() {
        let home = fixture("timeline");
        let timeline = build_timeline(&home.path, T - 3600.0, T);

        assert_eq!(timeline.minutes.len(), 61);
        // Buckets snap to the top of the minute, so the first one starts at or
        // just before T - 3600.
        assert!(timeline.from_ts <= T - 3600.0 && timeline.from_ts > T - 3660.0);

        let total_messages: i64 = timeline.minutes.iter().map(|m| m.messages).sum();
        assert_eq!(total_messages, 3, "two running + one done message before T");
        assert_eq!(timeline.digest.messages, 3);
        // 1500 tokens over 2 running messages + 600 over 1 done message.
        assert_eq!(timeline.digest.tokens, 1500 + 600);
        assert!(timeline.digest.active_minutes >= 1);
        assert!(timeline.markers.iter().any(|m| m.kind == "card_done"));
        assert!(timeline.sessions.iter().all(|s| s.id != "future"));
    }
}
