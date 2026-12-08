use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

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
    pub active_processes: Vec<ProcessInfo>,
    pub recent_steps: Vec<AgentStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentFlow {
    pub from_id: String,
    pub to_id: String,
    pub kind: String, // "delegation" | "gateway_active" | "process"
    pub label: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveLogEvent {
    pub timestamp: String,
    pub session_id: Option<String>,
    pub kind: String, // "api_call" | "tool" | "turn_start" | "turn_end" | "cron" | "gateway"
    pub summary: String,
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
    pub model_breakdown: Vec<ModelUsageStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LabSnapshot {
    pub hermes_home: String,
    pub hermes_found: bool,
    pub gateway: GatewayStatus,
    pub agents: Vec<AgentNode>,
    pub flows: Vec<AgentFlow>,
    pub processes: Vec<ProcessInfo>,
    pub delegations: Vec<DelegationInfo>,
    pub events: Vec<LiveLogEvent>,
    pub stats: SystemStats,
    pub collected_at: f64,
}

pub fn resolve_hermes_home() -> PathBuf {
    if let Ok(custom) = std::env::var("HERMES_HOME") {
        let p = PathBuf::from(custom);
        if p.exists() {
            return p;
        }
    }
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
}

fn now_unix_secs() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}

fn truncate_str(s: &str, max_chars: usize) -> String {
    let cleaned: String = s
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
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

fn clean_agent_name(display_name: Option<&str>, title: Option<&str>, source: &str, id: &str) -> String {
    if let Some(dn) = display_name {
        let trimmed = dn.trim();
        if !trimmed.is_empty() {
            // e.g. "Luân Đại Ca / #du-an-smart-class-iit" -> "#du-an-smart-class-iit"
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

fn infer_role(source: &str, parent_session_id: Option<&str>, title: &str) -> String {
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

fn read_gateway_status(home: &Path) -> GatewayStatus {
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

fn read_processes(home: &Path) -> Vec<ProcessInfo> {
    let path = home.join("processes.json");
    let Ok(raw) = fs::read_to_string(&path) else {
        return Vec::new();
    };
    let Ok(arr) = serde_json::from_str::<Vec<serde_json::Value>>(&raw) else {
        return Vec::new();
    };

    arr.into_iter()
        .filter_map(|item| {
            let session_id = item.get("session_id")?.as_str()?.to_string();
            let command = item.get("command")?.as_str().unwrap_or("").to_string();
            let pid = item.get("pid").and_then(|x| x.as_u64()).unwrap_or(0) as u32;
            let cwd = item.get("cwd").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let parent_session_id = item
                .get("parent_session_id")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            let started_at = item
                .get("started_at")
                .and_then(|x| x.as_f64())
                .unwrap_or(0.0);
            Some(ProcessInfo {
                session_id,
                command: truncate_str(&command, 90),
                pid,
                cwd,
                parent_session_id,
                started_at,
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
        lines.remove(0); // drop potentially cut first line
    }
    lines
}

fn parse_agent_logs(home: &Path) -> (Vec<LiveLogEvent>, HashMap<String, (String, Option<String>, String)>) {
    let log_path = home.join("logs").join("agent.log");
    let lines = read_tail_lines(&log_path, 48 * 1024);

    let mut events = Vec::new();
    // session_id -> (kind, tool_name, summary)
    let mut latest_by_session: HashMap<String, (String, Option<String>, String)> = HashMap::new();

    for line in lines.iter().rev().take(120) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        // Typical format: "2026-12-08 15:01:46,695 INFO [session_id] module: msg"
        let timestamp = trimmed.chars().take(19).collect::<String>();
        let mut session_id: Option<String> = None;

        if let Some(open_b) = trimmed.find('[') {
            if let Some(close_b) = trimmed[open_b + 1..].find(']') {
                let candidate = &trimmed[open_b + 1..open_b + 1 + close_b];
                if !candidate.contains(' ') && candidate.len() >= 8 {
                    session_id = Some(candidate.to_string());
                }
            }
        }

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

    (events, latest_by_session)
}

fn extract_tool_from_tool_calls_json(raw: Option<&str>) -> Option<String> {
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

fn empty_system_stats() -> SystemStats {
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

pub fn collect_snapshot() -> LabSnapshot {
    let home = resolve_hermes_home();
    let db_path = home.join("state.db");
    let now = now_unix_secs();

    let gateway = read_gateway_status(&home);
    let processes = read_processes(&home);
    let (events, latest_logs) = parse_agent_logs(&home);

    if !db_path.exists() {
        return LabSnapshot {
            hermes_home: home.to_string_lossy().to_string(),
            hermes_found: false,
            gateway,
            agents: Vec::new(),
            flows: Vec::new(),
            processes,
            delegations: Vec::new(),
            events,
            stats: empty_system_stats(),
            collected_at: now,
        };
    }

    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let Ok(conn) = Connection::open_with_flags(&db_path, flags) else {
        return LabSnapshot {
            hermes_home: home.to_string_lossy().to_string(),
            hermes_found: false,
            gateway,
            agents: Vec::new(),
            flows: Vec::new(),
            processes,
            delegations: Vec::new(),
            events,
            stats: empty_system_stats(),
            collected_at: now,
        };
    };
    let _ = conn.execute_batch("PRAGMA query_only = ON; PRAGMA busy_timeout = 100;");
    let stats = read_system_stats(&conn, now);

    // 1. Active turn leases
    let mut active_leases: HashSet<String> = HashSet::new();
    if let Ok(mut stmt) = conn.prepare("SELECT conversation_id FROM session_turn_leases") {
        if let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(0)) {
            for r in rows.flatten() {
                active_leases.insert(r);
            }
        }
    }

    // 2. Recent sessions (active or recently active, max 12 so the lab is tidy and readable)
    let mut agents: Vec<AgentNode> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();

    let session_sql = "
        SELECT id, source, display_name, title, model, parent_session_id,
               started_at, ended_at, COALESCE(last_activity_at, started_at) as last_act,
               COALESCE(message_count, 0), COALESCE(tool_call_count, 0),
               COALESCE(input_tokens, 0), COALESCE(output_tokens, 0)
        FROM sessions
        WHERE COALESCE(hidden, 0) = 0
          AND (COALESCE(message_count, 0) > 0 OR id IN (SELECT conversation_id FROM session_turn_leases))
        ORDER BY
          CASE WHEN id IN (SELECT conversation_id FROM session_turn_leases) THEN 0 ELSE 1 END,
          COALESCE(last_activity_at, started_at) DESC
        LIMIT 12
    ";

    if let Ok(mut stmt) = conn.prepare(session_sql) {
        if let Ok(rows) = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<String>>(4)?,
                row.get::<_, Option<String>>(5)?,
                row.get::<_, f64>(6)?,
                row.get::<_, Option<f64>>(7)?,
                row.get::<_, f64>(8)?,
                row.get::<_, i64>(9)?,
                row.get::<_, i64>(10)?,
                row.get::<_, i64>(11)?,
                row.get::<_, i64>(12)?,
            ))
        }) {
            for r in rows.flatten() {
                let (
                    id,
                    source,
                    display_name,
                    title_opt,
                    model_opt,
                    parent_session_id,
                    started_at,
                    ended_at,
                    last_activity_at,
                    message_count,
                    tool_call_count,
                    input_tokens,
                    output_tokens,
                ) = r;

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
                let has_active_lease = active_leases.contains(&id);

                // Fetch recent messages for this session
                let mut recent_steps: Vec<AgentStep> = Vec::new();
                let mut latest_msg_role: Option<String> = None;
                let mut latest_finish_reason: Option<String> = None;
                let mut latest_tool_name: Option<String> = None;
                let mut latest_preview = String::new();

                if let Ok(mut mstmt) = conn.prepare(
                    "SELECT id, role, tool_name, finish_reason, COALESCE(content, ''), tool_calls, timestamp
                     FROM messages
                     WHERE session_id = ?1
                     ORDER BY id DESC
                     LIMIT 10",
                ) {
                    if let Ok(mrows) = mstmt.query_map([&id], |mrow| {
                        Ok((
                            mrow.get::<_, i64>(0)?,
                            mrow.get::<_, String>(1)?,
                            mrow.get::<_, Option<String>>(2)?,
                            mrow.get::<_, Option<String>>(3)?,
                            mrow.get::<_, String>(4)?,
                            mrow.get::<_, Option<String>>(5)?,
                            mrow.get::<_, f64>(6)?,
                        ))
                    }) {
                        for (idx, m) in mrows.flatten().enumerate() {
                            let (mid, mrole, mtool, mfinish, mcontent, mtool_calls, mts) = m;
                            let extracted_tc = extract_tool_from_tool_calls_json(mtool_calls.as_deref());
                            let eff_tool = mtool.clone().or(extracted_tc);

                            let preview = if !mcontent.trim().is_empty() {
                                truncate_str(&mcontent, 110)
                            } else if let Some(ref t) = eff_tool {
                                format!("Calling tool: {}", t)
                            } else {
                                format!("({})", mrole)
                            };

                            if idx == 0 {
                                latest_msg_role = Some(mrole.clone());
                                latest_finish_reason = mfinish.clone();
                                latest_tool_name = eff_tool.clone();
                                latest_preview = preview.clone();
                            }

                            recent_steps.push(AgentStep {
                                id: mid,
                                role: mrole,
                                tool_name: eff_tool,
                                finish_reason: mfinish,
                                preview,
                                timestamp: mts,
                            });
                        }
                    }
                }
                recent_steps.reverse();

                // Match background processes
                let agent_procs: Vec<ProcessInfo> = processes
                    .iter()
                    .filter(|p| p.parent_session_id == id || p.session_id == id)
                    .cloned()
                    .collect();

                // Determine live status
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
                    active_processes: agent_procs,
                    recent_steps,
                });
            }
        }
    }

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
        agents,
        flows,
        processes,
        delegations,
        events,
        stats,
        collected_at: now,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_reads_local_hermes_safely() {
        let snap = collect_snapshot();
        assert!(!snap.hermes_home.is_empty());
        println!(
            "Hermes found: {}, gateway running: {}, agents: {}, flows: {}, events: {}",
            snap.hermes_found,
            snap.gateway.running,
            snap.agents.len(),
            snap.flows.len(),
            snap.events.len()
        );
    }
}
