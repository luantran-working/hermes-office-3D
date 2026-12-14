export type AgentStatus = 'thinking' | 'tool_use' | 'working' | 'idle' | 'completed';

export interface PlatformStatus {
  name: string;
  state: string;
}

export interface GatewayStatus {
  running: boolean;
  pid: number | null;
  version: string | null;
  active_agents: number;
  updated_at: string | null;
  platforms: PlatformStatus[];
}

export interface ProcessInfo {
  session_id: string;
  command: string;
  pid: number;
  cwd: string;
  parent_session_id: string;
  started_at: number;
  has_output_log: boolean;
}

export interface AgentStep {
  id: number;
  role: string;
  tool_name: string | null;
  finish_reason: string | null;
  preview: string;
  timestamp: number;
}

export interface AgentNode {
  id: string;
  name: string;
  channel: string;
  role: string;
  model: string;
  parent_session_id: string | null;
  cwd: string | null;
  project_name: string | null;
  project_color: string | null;
  status: AgentStatus;
  current_tool: string | null;
  current_thought: string;
  title: string;
  message_count: number;
  tool_call_count: number;
  input_tokens: number;
  output_tokens: number;
  started_at: number;
  last_activity_at: number;
  has_active_lease: boolean;
  has_error: boolean;
  last_error: string | null;
  active_processes: ProcessInfo[];
  recent_steps: AgentStep[];
}

export interface AgentFlow {
  from_id: string;
  to_id: string;
  kind: 'delegation' | 'gateway_active' | 'process' | string;
  label: string;
  active: boolean;
}

export interface LiveLogEvent {
  timestamp: string;
  session_id: string | null;
  kind: 'api_call' | 'tool' | 'turn_start' | 'turn_end' | 'cron' | 'gateway' | string;
  summary: string;
}

export interface ErrorAlert {
  timestamp: string;
  session_id: string | null;
  level: string;
  summary: string;
}

export interface KanbanTask {
  id: string;
  title: string;
  status: string;
  priority: number;
  assignee: string | null;
  session_id: string | null;
  worker_pid: number | null;
  created_at: number;
  started_at: number | null;
  completed_at: number | null;
  last_failure_error: string | null;
}

export interface CronJobInfo {
  id: string;
  name: string;
  schedule_display: string;
  enabled: boolean;
  state: string;
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: string | null;
  last_error: string | null;
}

export interface KanbanBoardSummary {
  slug: string;
  name: string;
  color: string;
  total: number;
  status_counts: Record<string, number>;
  tasks: KanbanTask[];
}

export interface DelegationInfo {
  delegation_id: string;
  parent_session_id: string | null;
  origin_session_id: string;
  state: string;
  dispatched_at: number;
  completed_at: number | null;
  summary: string;
}

export interface ModelUsageStat {
  model: string;
  sessions: number;
  total_tokens: number;
  tool_calls: number;
}

export interface SystemStats {
  total_sessions: number;
  total_messages: number;
  total_tool_calls: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_cache_read_tokens: number;
  total_api_calls: number;
  today_tokens: number;
  today_tool_calls: number;
  in_flight_tokens: number;
  model_breakdown: ModelUsageStat[];
}

export interface ProjectInfo {
  id: string;
  name: string;
  color: string;
  primary_path: string | null;
}

export interface HostMetrics {
  cpu_percent: number;
  mem_used_mb: number;
  mem_total_mb: number;
  mem_percent: number;
}

export interface LabSnapshot {
  hermes_home: string;
  hermes_found: boolean;
  gateway: GatewayStatus;
  host_metrics?: HostMetrics;
  agents: AgentNode[];
  flows: AgentFlow[];
  processes: ProcessInfo[];
  delegations: DelegationInfo[];
  kanban_tasks: KanbanTask[];
  cron_jobs: CronJobInfo[];
  projects: ProjectInfo[];
  errors: ErrorAlert[];
  events: LiveLogEvent[];
  stats: SystemStats;
  collected_at: number;
  /** Wall time inside Rust `collect_snapshot()` (ms). Absent in demo/legacy payloads. */
  collect_ms?: number | null;
}

export type CameraPreset = 'overview' | 'top' | 'core' | 'telemetry' | 'cron' | 'kanban' | 'focus';
export type ThemeMode = 'dark' | 'light';

/* ---------------------------------------------------------------------------
   Replay 24h (docs/replay-24h.md) — snake_case mirrors the Rust structs in
   src-tauri/src/replay.rs so both sides read the same JSON.
--------------------------------------------------------------------------- */

export type ReplayMarkerKind =
  | 'session_start'
  | 'session_end'
  | 'card_done'
  | 'card_started'
  | 'cron_run'
  | 'error';

export interface ReplayMinute {
  /** Unix seconds, top of the minute. */
  ts: number;
  messages: number;
  tool_calls: number;
  errors: number;
  active_sessions: number;
  /** Estimated token delta inside this minute. */
  tokens: number;
}

export interface ReplayMarker {
  ts: number;
  kind: ReplayMarkerKind | string;
  label: string;
  session_id: string | null;
}

export interface ReplaySessionSpan {
  id: string;
  name: string;
  model: string;
  project_name: string | null;
  started_at: number;
  last_activity_at: number;
  ended_at: number | null;
  messages: number;
  tool_calls: number;
  tokens: number;
}

export interface ReplayDigest {
  sessions: number;
  /** Minutes that actually carried activity. */
  active_minutes: number;
  messages: number;
  tool_calls: number;
  tokens: number;
  cards_done: number;
  cron_runs: number;
  errors: number;
  busiest_minute_ts: number;
}

export interface LabTimeline {
  from_ts: number;
  to_ts: number;
  /** One entry per minute across [from_ts, to_ts]; empty minutes are zeros. */
  minutes: ReplayMinute[];
  /** Capped at ~400 markers, newest kept. */
  markers: ReplayMarker[];
  sessions: ReplaySessionSpan[];
  digest: ReplayDigest;
}

export interface ChatMessageItem {
  id: number;
  role: 'user' | 'assistant' | 'tool' | string;
  content: string;
  tool_name: string | null;
  timestamp: number;
}

export interface ChatStreamEvent {
  run_id: string;
  session_id: string;
  event_type: 'init' | 'text' | 'tool_use' | 'tool_result' | 'result' | 'error' | 'done' | string;
  text: string;
  tool_name: string | null;
  is_error: boolean;
  exit_code: number | null;
}
