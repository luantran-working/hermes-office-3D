import type {
  AgentFlow,
  AgentNode,
  CronJobInfo,
  DelegationInfo,
  ErrorAlert,
  GatewayStatus,
  HostMetrics,
  KanbanTask,
  LabSnapshot,
  LiveLogEvent,
  ProcessInfo,
  ProjectInfo,
  SystemStats,
} from '../types/hermes';

/**
 * Structural sharing for LabSnapshot (card t_4afcbdb9).
 *
 * The Rust bridge emits a brand-new object graph on every tick (~400ms),
 * which defeats every `memo()` boundary downstream: `snapshot.agents` is a
 * new array reference even when nothing changed, so AgentRosterPanel,
 * InspectorAndStreamPanel, Minimap2D, TopBar, BottomBar and LabScene all
 * re-render. `shareSnapshot(prev, next)` reuses the previous reference for
 * every slice whose contents are shallow-equal, and reuses individual
 * unchanged agent objects inside a changed agents array.
 *
 * Signatures are intentionally cheap (length + a few scalar fields), not
 * cryptographic: a false "changed" only costs one extra render, while a
 * false "same" would freeze the UI. Every comparator below errs toward
 * "changed" when in doubt.
 */

function sameAgent(a: AgentNode, b: AgentNode): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.status === b.status &&
    a.current_tool === b.current_tool &&
    a.current_thought === b.current_thought &&
    a.title === b.title &&
    a.message_count === b.message_count &&
    a.tool_call_count === b.tool_call_count &&
    a.input_tokens === b.input_tokens &&
    a.output_tokens === b.output_tokens &&
    a.last_activity_at === b.last_activity_at &&
    a.has_active_lease === b.has_active_lease &&
    a.has_error === b.has_error &&
    a.last_error === b.last_error &&
    a.model === b.model &&
    a.channel === b.channel &&
    a.project_name === b.project_name &&
    a.parent_session_id === b.parent_session_id &&
    a.active_processes.length === b.active_processes.length &&
    a.recent_steps.length === b.recent_steps.length
  );
}

function shareAgents(prev: AgentNode[], next: AgentNode[]): AgentNode[] {
  if (prev === next) return prev;
  if (prev.length !== next.length) return next;
  let same = true;
  const out = new Array<AgentNode>(next.length);
  for (let i = 0; i < next.length; i++) {
    const p = prev[i];
    const n = next[i];
    if (p.id !== n.id || !sameAgent(p, n)) {
      same = false;
      out[i] = n;
    } else {
      out[i] = p;
    }
  }
  return same ? prev : out;
}

function sameFlow(a: AgentFlow, b: AgentFlow): boolean {
  return a.from_id === b.from_id && a.to_id === b.to_id && a.kind === b.kind && a.active === b.active;
}

function sameEvent(a: LiveLogEvent, b: LiveLogEvent): boolean {
  return (
    a.timestamp === b.timestamp &&
    a.session_id === b.session_id &&
    a.kind === b.kind &&
    a.summary === b.summary
  );
}

function sameError(a: ErrorAlert, b: ErrorAlert): boolean {
  return a.timestamp === b.timestamp && a.session_id === b.session_id && a.summary === b.summary;
}

function sameProcess(a: ProcessInfo, b: ProcessInfo): boolean {
  return a.session_id === b.session_id && a.pid === b.pid && a.command === b.command;
}

function sameKanban(a: KanbanTask, b: KanbanTask): boolean {
  return (
    a.id === b.id &&
    a.status === b.status &&
    a.title === b.title &&
    a.priority === b.priority &&
    a.assignee === b.assignee &&
    a.worker_pid === b.worker_pid
  );
}

function sameCron(a: CronJobInfo, b: CronJobInfo): boolean {
  return (
    a.id === b.id &&
    a.enabled === b.enabled &&
    a.state === b.state &&
    a.last_run_at === b.last_run_at &&
    a.last_status === b.last_status &&
    a.next_run_at === b.next_run_at
  );
}

function sameDelegation(a: DelegationInfo, b: DelegationInfo): boolean {
  return a.delegation_id === b.delegation_id && a.state === b.state && a.completed_at === b.completed_at;
}

function sameProject(a: ProjectInfo, b: ProjectInfo): boolean {
  return a.id === b.id && a.name === b.name && a.color === b.color;
}

function shareArray<T>(prev: T[], next: T[], same: (a: T, b: T) => boolean): T[] {
  if (prev === next) return prev;
  if (prev.length !== next.length) return next;
  for (let i = 0; i < next.length; i++) {
    if (!same(prev[i], next[i])) return next;
  }
  return prev;
}

function sameStats(a: SystemStats, b: SystemStats): boolean {
  return (
    a.total_sessions === b.total_sessions &&
    a.total_messages === b.total_messages &&
    a.total_tool_calls === b.total_tool_calls &&
    a.total_input_tokens === b.total_input_tokens &&
    a.total_output_tokens === b.total_output_tokens &&
    a.total_cache_read_tokens === b.total_cache_read_tokens &&
    a.total_api_calls === b.total_api_calls &&
    a.today_tokens === b.today_tokens &&
    a.today_tool_calls === b.today_tool_calls &&
    a.in_flight_tokens === b.in_flight_tokens &&
    a.model_breakdown.length === b.model_breakdown.length &&
    a.model_breakdown.every(
      (m, i) =>
        m.model === b.model_breakdown[i].model && m.total_tokens === b.model_breakdown[i].total_tokens
    )
  );
}

function sameGateway(a: GatewayStatus, b: GatewayStatus): boolean {
  return (
    a.running === b.running &&
    a.pid === b.pid &&
    a.active_agents === b.active_agents &&
    a.version === b.version &&
    a.platforms.length === b.platforms.length
  );
}

function sameHostMetrics(a: HostMetrics | undefined, b: HostMetrics | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.cpu_percent === b.cpu_percent &&
    a.mem_used_mb === b.mem_used_mb &&
    a.mem_total_mb === b.mem_total_mb
  );
}

/** Return `next` with every unchanged slice replaced by `prev`'s reference. */
export function shareSnapshot(prev: LabSnapshot, next: LabSnapshot): LabSnapshot {
  if (prev === next) return prev;
  const agents = shareAgents(prev.agents, next.agents);
  const flows = shareArray(prev.flows, next.flows, sameFlow);
  const processes = shareArray(prev.processes, next.processes, sameProcess);
  const delegations = shareArray(prev.delegations, next.delegations, sameDelegation);
  const kanban_tasks = shareArray(prev.kanban_tasks, next.kanban_tasks, sameKanban);
  const cron_jobs = shareArray(prev.cron_jobs, next.cron_jobs, sameCron);
  const projects = shareArray(prev.projects, next.projects, sameProject);
  const errors = shareArray(prev.errors, next.errors, sameError);
  const events = shareArray(prev.events, next.events, sameEvent);
  const stats = sameStats(prev.stats, next.stats) ? prev.stats : next.stats;
  const gateway = sameGateway(prev.gateway, next.gateway) ? prev.gateway : next.gateway;
  const host_metrics = sameHostMetrics(prev.host_metrics, next.host_metrics)
    ? prev.host_metrics
    : next.host_metrics;

  if (
    agents === prev.agents &&
    flows === prev.flows &&
    processes === prev.processes &&
    delegations === prev.delegations &&
    kanban_tasks === prev.kanban_tasks &&
    cron_jobs === prev.cron_jobs &&
    projects === prev.projects &&
    errors === prev.errors &&
    events === prev.events &&
    stats === prev.stats &&
    gateway === prev.gateway &&
    host_metrics === prev.host_metrics &&
    prev.hermes_home === next.hermes_home &&
    prev.hermes_found === next.hermes_found
  ) {
    return prev;
  }
  return {
    ...next,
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
    gateway,
    host_metrics,
  };
}
