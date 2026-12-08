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
  model_breakdown: ModelUsageStat[];
}

export interface LabSnapshot {
  hermes_home: string;
  hermes_found: boolean;
  gateway: GatewayStatus;
  agents: AgentNode[];
  flows: AgentFlow[];
  processes: ProcessInfo[];
  delegations: DelegationInfo[];
  events: LiveLogEvent[];
  stats: SystemStats;
  collected_at: number;
}

export type CameraPreset = 'overview' | 'top' | 'core' | 'telemetry' | 'focus';
export type ThemeMode = 'dark' | 'light';
