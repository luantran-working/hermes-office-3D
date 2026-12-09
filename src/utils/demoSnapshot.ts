import type {
  AgentFlow,
  AgentNode,
  AgentStatus,
  CronJobInfo,
  DelegationInfo,
  ErrorAlert,
  KanbanTask,
  LabSnapshot,
  LiveLogEvent,
  ProcessInfo,
  ProjectInfo,
  SystemStats,
} from '../types/hermes';

/**
 * Synthetic telemetry used when the app runs outside Tauri and no desktop
 * bridge is reachable (static web preview, phone browser, demo builds).
 *
 * Values are deliberate: the 3D lab needs a mix of statuses so workstations,
 * screen textures, walking agents and error beacons all render.
 */

const PROJECTS: ProjectInfo[] = [
  {
    id: 'p-labs',
    name: 'hermes-office-3d',
    color: '#38bdf8',
    primary_path: 'D:/Freelance-Jobs/hermes-labs',
  },
  {
    id: 'p-lms',
    name: 'lms',
    color: '#a78bfa',
    primary_path: 'C:/Users/admin/Documents/SourceCode2025/lms-project',
  },
  {
    id: 'p-check',
    name: 'iit-checktasks',
    color: '#34d399',
    primary_path: 'D:/SourceCode2025/IIT-Checktasks',
  },
  {
    id: 'p-smart',
    name: 'smart-class-iit',
    color: '#f59e0b',
    primary_path: 'D:/SourceCode2026/smart-class-iit',
  },
];

interface AgentSeed {
  id: string;
  name: string;
  channel: string;
  role: string;
  title: string;
  status: AgentStatus;
  tool: string | null;
  thought: string;
  project: number;
  input: number;
  output: number;
  messages: number;
  tools: number;
  error?: string;
}

const SEEDS: AgentSeed[] = [
  {
    id: 'sess-labs-ui',
    name: 'labs-preview',
    channel: 'discord',
    role: 'worker',
    title: 'Wire Tailscale preview bridge for hermes-office-3d',
    status: 'tool_use',
    tool: 'terminal',
    thought: 'Probing /api/snapshot on the desktop bridge before wiring the feed.',
    project: 0,
    input: 148_220,
    output: 26_410,
    messages: 42,
    tools: 31,
  },
  {
    id: 'sess-lms-api',
    name: 'lms-gateway',
    channel: 'discord',
    role: 'worker',
    title: 'Fix quiz attempt federation resolver on vm7',
    status: 'thinking',
    tool: null,
    thought: 'Comparing the attempts resolver against the schema — the score field is missing.',
    project: 1,
    input: 402_915,
    output: 55_120,
    messages: 96,
    tools: 74,
  },
  {
    id: 'sess-check-review',
    name: 'check-review',
    channel: 'kanban',
    role: 'reviewer',
    title: 'Review handoff cards for week 49',
    status: 'working',
    tool: 'kanban_list',
    thought: 'Cross-checking acceptance criteria against the reported evidence.',
    project: 2,
    input: 88_640,
    output: 12_980,
    messages: 24,
    tools: 19,
  },
  {
    id: 'sess-smart-deploy',
    name: 'smart-release',
    channel: 'cron',
    role: 'cron',
    title: 'Nightly Smart Class updater channel check',
    status: 'completed',
    tool: null,
    thought: 'Updater manifest matches the signed artifact — nothing to publish.',
    project: 3,
    input: 63_120,
    output: 9_440,
    messages: 12,
    tools: 8,
  },
  {
    id: 'sess-labs-crash',
    name: 'build-watchdog',
    channel: 'process',
    role: 'worker',
    title: 'Watch cargo build output for the Android target',
    status: 'idle',
    tool: null,
    thought: 'Waiting for the next build invocation.',
    project: 0,
    input: 31_880,
    output: 4_210,
    messages: 9,
    tools: 5,
    error: 'cargo: error: linker `aarch64-linux-android-clang` not found',
  },
  {
    id: 'sess-labs-doc',
    name: 'docs-writer',
    channel: 'local',
    role: 'worker',
    title: 'Write preview runbook into the repo',
    status: 'idle',
    tool: null,
    thought: 'Idle after finishing the runbook draft.',
    project: 0,
    input: 22_540,
    output: 6_780,
    messages: 7,
    tools: 4,
  },
  {
    id: 'sess-pets',
    name: 'pet-keeper',
    channel: 'local',
    role: 'worker',
    title: 'Tune cat & dog walking waypoints',
    status: 'tool_use',
    tool: 'patch',
    thought: 'Smoothing the corridor waypoint near WS-07 so pets stop clipping the chair.',
    project: 0,
    input: 74_360,
    output: 18_040,
    messages: 18,
    tools: 15,
  },
];

function seedProcesses(now: number): ProcessInfo[] {
  return [
    {
      session_id: 'sess-labs-ui',
      command: 'npm run dev -- --host 0.0.0.0',
      pid: 41208,
      cwd: 'D:/Freelance-Jobs/hermes-labs',
      parent_session_id: 'sess-labs-ui',
      started_at: now - 620,
      has_output_log: true,
    },
    {
      session_id: 'sess-pets',
      command: 'cargo check --lib',
      pid: 41884,
      cwd: 'D:/Freelance-Jobs/hermes-labs/src-tauri',
      parent_session_id: 'sess-pets',
      started_at: now - 190,
      has_output_log: true,
    },
  ];
}

function buildStats(agents: AgentNode[]): SystemStats {
  const input = agents.reduce((sum, a) => sum + a.input_tokens, 0);
  const output = agents.reduce((sum, a) => sum + a.output_tokens, 0);
  return {
    total_sessions: 137,
    total_messages: 2_486,
    total_tool_calls: 1_912,
    total_input_tokens: input * 6,
    total_output_tokens: output * 6,
    total_cache_read_tokens: Math.round(input * 4.2),
    total_api_calls: 3_204,
    today_tokens: Math.round((input + output) * 0.62),
    today_tool_calls: 268,
    in_flight_tokens:
      agents.filter((a) => a.status === 'thinking' || a.status === 'tool_use').length * 1_840,
    model_breakdown: [
      {
        model: 'deepseek-v4.1-flash',
        sessions: 88,
        total_tokens: Math.round((input + output) * 3.1),
        tool_calls: 1_204,
      },
      {
        model: 'claude-sonnet-4.5',
        sessions: 31,
        total_tokens: Math.round((input + output) * 1.6),
        tool_calls: 512,
      },
      {
        model: 'gpt-5.1-codex',
        sessions: 18,
        total_tokens: Math.round((input + output) * 0.7),
        tool_calls: 196,
      },
    ],
  };
}

function buildEvents(now: number): LiveLogEvent[] {
  const rows: Array<[number, string, string, string]> = [
    [6, 'sess-labs-ui', 'tool', 'terminal: npm run build finished in 12.4s'],
    [18, 'sess-lms-api', 'api_call', 'POST /graphql federated attempts -> 200 (3.2k tok)'],
    [34, 'sess-check-review', 'turn_start', 'reviewer started turn 4/8'],
    [51, 'sess-smart-deploy', 'cron', 'cron.scheduler: nightly updater check done'],
    [72, 'sess-pets', 'tool', 'patch: AgentCharacter.tsx +12 -8'],
    [88, 'sess-labs-ui', 'api_call', 'POST /v1/chat/completions -> 200 (1.1k tok)'],
    [104, 'gateway', 'gateway', 'gateway heartbeat ok — 2 active agents'],
    [121, 'sess-labs-crash', 'tool', 'terminal: cargo check failed (linker not found)'],
    [140, 'sess-lms-api', 'turn_end', 'turn finished: tool_use'],
    [163, 'sess-labs-doc', 'tool', 'write_file: docs/preview.md'],
  ];
  return rows.map(([secondsAgo, session, kind, summary]) => ({
    timestamp: new Date((now - secondsAgo) * 1000).toISOString(),
    session_id: session === 'gateway' ? null : session,
    kind,
    summary,
  }));
}

export function buildDemoSnapshot(maxDesks = 12): LabSnapshot {
  const now = Math.floor(Date.now() / 1000);
  const agents: AgentNode[] = SEEDS.slice(0, Math.max(6, Math.min(SEEDS.length, maxDesks))).map(
    (seed, index) => {
      const project = PROJECTS[seed.project];
      const stepCount = 4;
      return {
        id: seed.id,
        name: seed.name,
        channel: seed.channel,
        role: seed.role,
        model:
          index % 3 === 0
            ? 'opencode-go/deepseek-v4.1-flash'
            : index % 3 === 1
              ? 'anthropic/claude-sonnet-4.5'
              : 'openai/gpt-5.1-codex',
        parent_session_id: index === 2 ? 'sess-labs-ui' : null,
        cwd: project.primary_path,
        project_name: project.name,
        project_color: project.color,
        status: seed.status,
        current_tool: seed.tool,
        current_thought: seed.thought,
        title: seed.title,
        message_count: seed.messages,
        tool_call_count: seed.tools,
        input_tokens: seed.input,
        output_tokens: seed.output,
        started_at: now - 3_600 - index * 420,
        last_activity_at: now - index * 20,
        has_active_lease: seed.status !== 'idle' && seed.status !== 'completed',
        has_error: Boolean(seed.error),
        last_error: seed.error ?? null,
        active_processes: seed.id === 'sess-labs-ui' || seed.id === 'sess-pets'
          ? seedProcesses(now).filter((p) => p.session_id === seed.id)
          : [],
        recent_steps: Array.from({ length: stepCount }, (_, stepIndex) => ({
          id: index * 10 + stepIndex,
          role: stepIndex % 2 === 0 ? 'assistant' : 'tool',
          tool_name: stepIndex % 2 === 0 ? null : seed.tool || 'read_file',
          finish_reason: stepIndex === stepCount - 1 ? null : 'tool_calls',
          preview:
            stepIndex === stepCount - 1
              ? seed.thought
              : `${seed.tool || 'read_file'} · ${project.name} step ${stepIndex + 1}`,
          timestamp: now - (stepCount - stepIndex) * 37,
        })),
      };
    }
  );

  const flows: AgentFlow[] = [
    {
      from_id: 'sess-labs-ui',
      to_id: 'sess-labs-doc',
      kind: 'delegation',
      label: 'writes runbook',
      active: true,
    },
    {
      from_id: 'sess-labs-ui',
      to_id: 'sess-labs-crash',
      kind: 'process',
      label: 'cargo check',
      active: false,
    },
    {
      from_id: 'sess-check-review',
      to_id: 'sess-lms-api',
      kind: 'delegation',
      label: 'review handoff',
      active: true,
    },
    {
      from_id: 'gateway',
      to_id: 'sess-lms-api',
      kind: 'gateway_active',
      label: 'gateway',
      active: true,
    },
  ];

  const delegations: DelegationInfo[] = [
    {
      delegation_id: 'dlg-1',
      parent_session_id: 'sess-check-review',
      origin_session_id: 'sess-labs-ui',
      state: 'running',
      dispatched_at: now - 420,
      completed_at: null,
      summary: 'reviewer: verify LMS resolver fix',
    },
    {
      delegation_id: 'dlg-2',
      parent_session_id: 'sess-labs-ui',
      origin_session_id: 'sess-labs-ui',
      state: 'completed',
      dispatched_at: now - 2_100,
      completed_at: now - 1_600,
      summary: 'docs-writer: publish preview runbook',
    },
  ];

  const kanban_tasks: KanbanTask[] = [
    {
      id: 't_bridge',
      title: 'Bridge telemetry HTTP cho desktop',
      status: 'running',
      priority: 2,
      assignee: 'default',
      session_id: 'sess-labs-ui',
      worker_pid: 41208,
      created_at: now - 1_800,
      started_at: now - 900,
      completed_at: null,
      last_failure_error: null,
    },
    {
      id: 't_feed',
      title: 'Nguồn dữ liệu web/demo + mobile lite',
      status: 'ready',
      priority: 2,
      assignee: 'default',
      session_id: null,
      worker_pid: null,
      created_at: now - 1_700,
      started_at: null,
      completed_at: null,
      last_failure_error: null,
    },
    {
      id: 't_tailscale',
      title: 'Preview qua Tailscale (serve + proxy /api)',
      status: 'todo',
      priority: 1,
      assignee: 'default',
      session_id: null,
      worker_pid: null,
      created_at: now - 1_650,
      started_at: null,
      completed_at: null,
      last_failure_error: null,
    },
    {
      id: 't_apk',
      title: 'APK Android đọc telemetry qua Tailscale',
      status: 'blocked',
      priority: 1,
      assignee: 'default',
      session_id: null,
      worker_pid: null,
      created_at: now - 1_600,
      started_at: null,
      completed_at: null,
      last_failure_error: null,
    },
    {
      id: 't_pets',
      title: 'Tune cat & dog walking waypoints',
      status: 'done',
      priority: 0,
      assignee: 'default',
      session_id: 'sess-pets',
      worker_pid: null,
      created_at: now - 9_600,
      started_at: now - 9_400,
      completed_at: now - 7_800,
      last_failure_error: null,
    },
  ];

  const cron_jobs: CronJobInfo[] = [
    {
      id: 'cron-nightly',
      name: 'nightly-updater-check',
      schedule_display: '0 2 * * *',
      enabled: true,
      state: 'scheduled',
      next_run_at: new Date((now + 18_000) * 1000).toISOString(),
      last_run_at: new Date((now - 68_400) * 1000).toISOString(),
      last_status: 'ok',
      last_error: null,
    },
    {
      id: 'cron-inbox',
      name: 'inbox-triage',
      schedule_display: 'every 30m',
      enabled: true,
      state: 'running',
      next_run_at: new Date((now + 1_200) * 1000).toISOString(),
      last_run_at: new Date((now - 600) * 1000).toISOString(),
      last_status: 'ok',
      last_error: null,
    },
    {
      id: 'cron-release',
      name: 'lms-release-watch',
      schedule_display: '0 9 * * 1-5',
      enabled: false,
      state: 'paused',
      next_run_at: null,
      last_run_at: new Date((now - 172_800) * 1000).toISOString(),
      last_status: 'error',
      last_error: 'ssh vm6: connection timed out',
    },
  ];

  const errors: ErrorAlert[] = [
    {
      timestamp: new Date((now - 121) * 1000).toISOString(),
      session_id: 'sess-labs-crash',
      level: 'error',
      summary: 'cargo: linker `aarch64-linux-android-clang` not found',
    },
    {
      timestamp: new Date((now - 172_800) * 1000).toISOString(),
      session_id: null,
      level: 'warn',
      summary: 'cron lms-release-watch: ssh vm6 timeout',
    },
  ];

  const snapshot: LabSnapshot = {
    hermes_home: 'demo://no-desktop-bridge',
    hermes_found: false,
    gateway: {
      running: true,
      pid: 39_884,
      version: 'demo',
      active_agents: agents.filter(
        (a) => a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
      ).length,
      updated_at: new Date(now * 1000).toISOString(),
      platforms: [
        { name: 'discord', state: 'connected' },
        { name: 'local', state: 'ready' },
      ],
    },
    host_metrics: {
      cpu_percent: 24.6,
      mem_used_mb: 14_280,
      mem_total_mb: 32_768,
      mem_percent: 43.6,
    },
    agents,
    flows,
    processes: seedProcesses(now),
    delegations,
    kanban_tasks,
    cron_jobs,
    projects: PROJECTS,
    errors,
    events: buildEvents(now),
    stats: buildStats(agents),
    collected_at: now,
  };

  return snapshot;
}

/** Keeps the demo feed alive: tokens climb, active agents advance a little. */
export function advanceDemoSnapshot(prev: LabSnapshot): LabSnapshot {
  const now = Math.floor(Date.now() / 1000);
  const tick = (prev.collected_at ? now - prev.collected_at : 1) || 1;

  const agents = prev.agents.map((agent, index) => {
    const isActive =
      agent.status === 'thinking' || agent.status === 'tool_use' || agent.status === 'working';
    if (!isActive) return agent;
    const bump = Math.round((index + 1) * 37 * tick * (0.6 + Math.random() * 0.8));
    return {
      ...agent,
      input_tokens: agent.input_tokens + bump,
      output_tokens: agent.output_tokens + Math.round(bump * 0.22),
      message_count: agent.message_count + (Math.random() > 0.85 ? 1 : 0),
      last_activity_at: now,
    };
  });

  const stats = buildStats(agents);
  const events = prev.events.slice(0, 9);
  if (Math.random() > 0.55) {
    const speaker = agents[Math.floor(Math.random() * agents.length)];
    events.unshift({
      timestamp: new Date(now * 1000).toISOString(),
      session_id: speaker.id,
      kind: speaker.status === 'tool_use' ? 'tool' : 'api_call',
      summary:
        speaker.status === 'tool_use'
          ? `${speaker.current_tool || 'tool'}: ${speaker.current_thought.slice(0, 62)}`
          : `turn continues (${speaker.message_count} msgs)`,
    });
  }

  return {
    ...prev,
    agents,
    events,
    stats,
    host_metrics: {
      cpu_percent: Number((18 + Math.random() * 24).toFixed(1)),
      mem_used_mb: 14_100 + Math.round(Math.random() * 650),
      mem_total_mb: 32_768,
      mem_percent: Number((43.2 + Math.random() * 2.1).toFixed(1)),
    },
    gateway: {
      ...prev.gateway,
      active_agents: agents.filter(
        (a) => a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
      ).length,
      updated_at: new Date(now * 1000).toISOString(),
    },
    collected_at: now,
  };
}
