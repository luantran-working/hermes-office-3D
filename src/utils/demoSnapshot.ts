import type {
  AgentFlow,
  AgentNode,
  AgentStatus,
  CronJobInfo,
  DelegationInfo,
  ErrorAlert,
  KanbanTask,
  LabSnapshot,
  LabTimeline,
  LiveLogEvent,
  ProcessInfo,
  ProjectInfo,
  ReplayDigest,
  ReplayMarker,
  ReplayMinute,
  ReplaySessionSpan,
  SystemStats,
} from '../types/hermes';
import { REPLAY_HOURS, hash01 } from './replay';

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
    primary_path: 'D:/Freelance-Jobs/HermesOffice3D',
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
      cwd: 'D:/Freelance-Jobs/HermesOffice3D',
      parent_session_id: 'sess-labs-ui',
      started_at: now - 620,
      has_output_log: true,
    },
    {
      session_id: 'sess-pets',
      command: 'cargo check --lib',
      pid: 41884,
      cwd: 'D:/Freelance-Jobs/HermesOffice3D/src-tauri',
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

/* ---------------------------------------------------------------------------
   Replay 24h demo data (docs/replay-24h.md)

   The desktop build reads the timeline from state.db/logs; the web/demo build
   has no backend, so it synthesises a day that *looks* like a real office:
   quiet at night, busy between 9 and 18, a few overlapping sessions, kanban
   and cron blips. Every value is derived from `hash01(ts)` so a redraw or a
   re-open shows the same recording.
--------------------------------------------------------------------------- */

interface DemoSessionPlan {
  /** Index into SEEDS. */
  seed: number;
  /** Where in the 24h window the session starts (0..1). */
  start: number;
  minutes: number;
}

const DEMO_SESSION_PLANS: DemoSessionPlan[] = [
  { seed: 0, start: 0.04, minutes: 300 },
  { seed: 1, start: 0.13, minutes: 420 },
  { seed: 2, start: 0.28, minutes: 260 },
  { seed: 3, start: 0.4, minutes: 120 },
  { seed: 4, start: 0.52, minutes: 380 },
  { seed: 5, start: 0.63, minutes: 240 },
  { seed: 6, start: 0.78, minutes: 460 },
];

/** Local-clock office load: dead quiet 0-6, ramp at 8, peak 11-17, wind down 20+. */
const DAY_CURVE: Array<[number, number]> = [
  [0, 0.03],
  [5, 0.05],
  [7, 0.3],
  [9, 0.85],
  [11, 1],
  [12, 0.5],
  [13, 0.95],
  [16, 1],
  [18, 0.6],
  [20, 0.32],
  [22, 0.1],
  [24, 0.03],
];

const DEMO_CARD_TITLES = [
  'Bridge telemetry HTTP cho desktop',
  'Nguồn dữ liệu web/demo + mobile lite',
  'Preview qua Tailscale (serve + proxy /api)',
  'Tune cat & dog walking waypoints',
  'APK Android đọc telemetry qua Tailscale',
];

const DEMO_ERROR_LABELS = [
  'cargo: linker `aarch64-linux-android-clang` not found',
  'ssh vm6: connection timed out',
  'graphql attempts resolver: score field missing',
];

/** 0..1 load for a wall-clock second — night is calm, working hours are busy. */
export function dayIntensity(unixSecs: number): number {
  const d = new Date(unixSecs * 1000);
  const hour = d.getHours() + d.getMinutes() / 60;
  for (let i = 1; i < DAY_CURVE.length; i += 1) {
    const [h1, v1] = DAY_CURVE[i];
    const [h0, v0] = DAY_CURVE[i - 1];
    if (hour <= h1) {
      const t = h1 === h0 ? 1 : (hour - h0) / (h1 - h0);
      return v0 + (v1 - v0) * t;
    }
  }
  return DAY_CURVE[DAY_CURVE.length - 1][1];
}

/**
 * 10-minute anchor: a demo window that moves every minute would shift the
 * session spans between the timeline and each `snapshotAt()` call, making the
 * roster flicker at span edges.
 */
function demoWindow(nowSecs: number): { from: number; to: number } {
  const to = Math.floor(nowSecs / 600) * 600;
  return { from: to - REPLAY_HOURS * 3600, to };
}

function demoSpans(from: number, to: number) {
  return DEMO_SESSION_PLANS.map((plan, index) => {
    const seed = SEEDS[plan.seed];
    const project = PROJECTS[seed.project];
    const startedAt = from + Math.round(plan.start * REPLAY_HOURS * 3600);
    const plannedEnd = startedAt + plan.minutes * 60;
    // A span that runs into "now" is still open, exactly like a live session.
    const endedAt = plannedEnd <= to - 120 ? plannedEnd : null;
    return {
      index,
      seed,
      project,
      id: seed.id,
      name: seed.name,
      model: index % 3 === 0
        ? 'opencode-go/deepseek-v4.1-flash'
        : index % 3 === 1
          ? 'anthropic/claude-sonnet-4.5'
          : 'openai/gpt-5.1-codex',
      started_at: startedAt,
      ended_at: endedAt,
      last_activity_at: endedAt ?? Math.round(to - 40 - hash01(startedAt) * 200),
    };
  });
}

/**
 * A full 24h recording for the no-backend demo: one bucket per minute, session
 * spans that overlap like a real shift, markers from sessions/cards/cron and a
 * digest computed from the very same buckets (so the panel can never disagree
 * with the chart).
 */
export function buildDemoTimeline(nowSecs = Math.floor(Date.now() / 1000)): LabTimeline {
  const { from, to } = demoWindow(nowSecs);
  const spans = demoSpans(from, to);

  const minutes: ReplayMinute[] = [];
  for (let ts = from; ts <= to; ts += 60) {
    minutes.push({ ts, messages: 0, tool_calls: 0, errors: 0, active_sessions: 0, tokens: 0 });
  }
  const indexOf = (ts: number) => Math.round((ts - from) / 60);
  const totals = new Map<string, { messages: number; tool_calls: number; tokens: number }>();

  for (const span of spans) {
    const spanTotals = { messages: 0, tool_calls: 0, tokens: 0 };
    const first = Math.max(span.started_at, from);
    const last = Math.min(span.ended_at ?? to, to);
    for (let ts = Math.ceil(first / 60) * 60; ts <= last; ts += 60) {
      const minute = minutes[indexOf(ts)];
      if (!minute) continue;
      minute.active_sessions += 1;
      const intensity = dayIntensity(ts);
      const noise = hash01(ts + span.index * 7_717);
      // A session that sits idle at 3am should not produce traffic.
      const messages = intensity < 0.12 ? (noise > 0.94 ? 1 : 0) : Math.round(intensity * (0.8 + noise * 2.2));
      const tools = Math.round(messages * (0.5 + hash01(ts + span.index * 331) * 0.6));
      const tokens = messages * Math.round(280 + hash01(ts + span.index * 47) * 520);
      minute.messages += messages;
      minute.tool_calls += tools;
      minute.tokens += tokens;
      if (hash01(ts * 7 + span.index * 913) < 0.004) minute.errors += 1;
      spanTotals.messages += messages;
      spanTotals.tool_calls += tools;
      spanTotals.tokens += tokens;
    }
    totals.set(span.id, spanTotals);
  }

  const markers: ReplayMarker[] = [];
  const pushMarker = (marker: ReplayMarker) => {
    if (marker.ts >= from && marker.ts <= to) markers.push(marker);
  };

  for (const span of spans) {
    const spanTotals = totals.get(span.id) ?? { messages: 0, tool_calls: 0, tokens: 0 };
    const end = span.ended_at ?? to;
    pushMarker({
      ts: Math.round(span.started_at / 60) * 60,
      kind: 'session_start',
      label: `${span.name} · ${span.project.name}`,
      session_id: span.id,
    });
    if (span.ended_at !== null) {
      pushMarker({
        ts: Math.round(span.ended_at / 60) * 60,
        kind: 'session_end',
        label: span.name,
        session_id: span.id,
      });
    }
    const cardStarts = [0.12, 0.5];
    cardStarts.forEach((frac, i) => {
      pushMarker({
        ts: Math.round((span.started_at + (end - span.started_at) * frac) / 60) * 60,
        kind: 'card_started',
        label: DEMO_CARD_TITLES[(span.seed.project + i * 2) % DEMO_CARD_TITLES.length],
        session_id: span.id,
      });
    });
    [0.22, 0.48, 0.71].forEach((frac, i) => {
      pushMarker({
        ts: Math.round((span.started_at + (end - span.started_at) * frac) / 60) * 60,
        kind: 'card_done',
        label: DEMO_CARD_TITLES[(span.seed.project + i) % DEMO_CARD_TITLES.length],
        session_id: span.id,
      });
    });
    if (spanTotals.messages === 0) continue;
  }

  // Cron station: the two jobs that actually fire during a day.
  for (const hour of [2, 9, 14, 20]) {
    const today = new Date(to * 1000);
    for (const dayOffset of [-1, 0]) {
      const slot = new Date(today);
      slot.setDate(slot.getDate() + dayOffset);
      slot.setHours(hour, dayOffset === 0 ? 5 : 0, 0, 0);
      pushMarker({
        ts: Math.floor(slot.getTime() / 1000 / 60) * 60,
        kind: 'cron_run',
        label: hour === 2 ? 'nightly-updater-check' : 'inbox-triage',
        session_id: null,
      });
    }
  }

  const errorMinutes = minutes.filter((m) => m.errors > 0 && dayIntensity(m.ts) > 0.4).slice(-4);
  errorMinutes.forEach((minute, i) => {
    pushMarker({
      ts: minute.ts,
      kind: 'error',
      label: DEMO_ERROR_LABELS[i % DEMO_ERROR_LABELS.length],
      session_id: spans[i % spans.length]?.id ?? null,
    });
  });

  markers.sort((a, b) => a.ts - b.ts);
  const cappedMarkers = markers.length > 400 ? markers.slice(-400) : markers;

  const sessions: ReplaySessionSpan[] = spans.map((span) => {
    const spanTotals = totals.get(span.id) ?? { messages: 0, tool_calls: 0, tokens: 0 };
    return {
      id: span.id,
      name: span.name,
      model: span.model,
      project_name: span.project.name,
      started_at: span.started_at,
      last_activity_at: span.last_activity_at,
      ended_at: span.ended_at,
      messages: spanTotals.messages,
      tool_calls: spanTotals.tool_calls,
      tokens: spanTotals.tokens,
    };
  });

  const digest: ReplayDigest = {
    sessions: sessions.length,
    active_minutes: minutes.filter((m) => m.messages + m.tool_calls > 0).length,
    messages: minutes.reduce((sum, m) => sum + m.messages, 0),
    tool_calls: minutes.reduce((sum, m) => sum + m.tool_calls, 0),
    tokens: minutes.reduce((sum, m) => sum + m.tokens, 0),
    cards_done: cappedMarkers.filter((m) => m.kind === 'card_done').length,
    cron_runs: cappedMarkers.filter((m) => m.kind === 'cron_run').length,
    errors: minutes.reduce((sum, m) => sum + m.errors, 0),
    busiest_minute_ts: minutes.reduce(
      (best, m) => (m.messages + m.tool_calls > best.load ? { load: m.messages + m.tool_calls, ts: m.ts } : best),
      { load: -1, ts: from }
    ).ts,
  };

  return { from_ts: from, to_ts: to, minutes, markers: cappedMarkers, sessions, digest };
}

/**
 * Rebuild the demo office at a past moment. Sessions that had not started yet
 * are simply not there, sessions that ended are marked `completed`, and every
 * counter is scaled by how far into the session `at` falls.
 */
export function demoSnapshotAt(at: number, maxDesks = 12): LabSnapshot {
  const timeline = buildDemoTimeline();
  const clamped = Math.min(Math.max(at, timeline.from_ts), timeline.to_ts);
  const currentMinuteTs = Math.floor(clamped / 60) * 60;
  const minuteByTs = new Map(timeline.minutes.map((m) => [m.ts, m]));
  const spanById = new Map(timeline.sessions.map((s) => [s.id, s]));
  const erroredSessions = new Set(
    timeline.markers.filter((m) => m.kind === 'error' && m.ts <= clamped).map((m) => m.session_id)
  );
  const minute = minuteByTs.get(currentMinuteTs);
  const officeActive = (minute?.active_sessions ?? 0) > 0;
  const base = buildDemoSnapshot(maxDesks);

  const agents = base.agents.flatMap((agent, index) => {
    const span = spanById.get(agent.id);
    if (!span || span.started_at > clamped) return [];
    const ended = span.ended_at !== null && span.ended_at <= clamped;
    const spanLength = Math.max(60, span.last_activity_at - span.started_at);
    const fraction = Math.min(1, Math.max(0, (clamped - span.started_at) / spanLength));
    const roll = hash01(currentMinuteTs + index * 419);
    const status: AgentStatus = ended
      ? 'completed'
      : officeActive
        ? roll > 0.62
          ? 'tool_use'
          : roll > 0.18
            ? 'working'
            : 'idle'
        : 'idle';
    const active = status === 'tool_use' || status === 'working';
    return [
      {
        ...agent,
        status,
        current_tool: status === 'tool_use' ? agent.current_tool : null,
        current_thought: active ? agent.current_thought : '',
        message_count: Math.round(span.messages * fraction),
        tool_call_count: Math.round(span.tool_calls * fraction),
        input_tokens: Math.round(span.tokens * fraction * 0.82),
        output_tokens: Math.round(span.tokens * fraction * 0.18),
        started_at: span.started_at,
        last_activity_at: Math.min(clamped, span.last_activity_at),
        has_active_lease: false,
        has_error: erroredSessions.has(agent.id),
        active_processes: [],
        recent_steps: agent.recent_steps.filter((step) => step.timestamp <= clamped),
      } satisfies AgentNode,
    ];
  });

  const activeIds = new Set(
    agents
      .filter((a) => a.status === 'tool_use' || a.status === 'working')
      .map((a) => a.id)
  );
  const visibleIds = new Set(agents.map((a) => a.id));

  const gatewayRunning = timeline.minutes.some(
    (m) => m.active_sessions > 0 && m.ts > clamped - 300 && m.ts <= clamped
  );

  const inputTokens = agents.reduce((sum, a) => sum + a.input_tokens, 0);
  const outputTokens = agents.reduce((sum, a) => sum + a.output_tokens, 0);
  const models = new Map<string, { sessions: number; total_tokens: number; tool_calls: number }>();
  for (const agent of agents) {
    const entry = models.get(agent.model) ?? { sessions: 0, total_tokens: 0, tool_calls: 0 };
    entry.sessions += 1;
    entry.total_tokens += agent.input_tokens + agent.output_tokens;
    entry.tool_calls += agent.tool_call_count;
    models.set(agent.model, entry);
  }

  const stats: SystemStats = {
    total_sessions: agents.length,
    total_messages: agents.reduce((sum, a) => sum + a.message_count, 0),
    total_tool_calls: agents.reduce((sum, a) => sum + a.tool_call_count, 0),
    total_input_tokens: inputTokens,
    total_output_tokens: outputTokens,
    total_cache_read_tokens: Math.round(inputTokens * 0.7),
    total_api_calls: agents.reduce((sum, a) => sum + a.message_count, 0),
    today_tokens: inputTokens + outputTokens,
    today_tool_calls: agents.reduce((sum, a) => sum + a.tool_call_count, 0),
    in_flight_tokens: 0,
    model_breakdown: Array.from(models.entries())
      .map(([model, entry]) => ({ model, ...entry }))
      .sort((a, b) => b.total_tokens - a.total_tokens),
  };

  const toSecs = (value: string | null) => (value ? Math.floor(new Date(value).getTime() / 1000) : null);

  return {
    ...base,
    hermes_home: 'demo://replay',
    gateway: {
      ...base.gateway,
      running: gatewayRunning,
      pid: null,
      active_agents: activeIds.size,
      updated_at: new Date(clamped * 1000).toISOString(),
    },
    host_metrics: base.host_metrics
      ? {
          ...base.host_metrics,
          cpu_percent: Number((6 + 34 * dayIntensity(clamped)).toFixed(1)),
          mem_percent: Number((38 + 14 * dayIntensity(clamped)).toFixed(1)),
        }
      : undefined,
    agents,
    flows: base.flows.filter(
      (flow) =>
        (flow.from_id === 'gateway' || visibleIds.has(flow.from_id)) && visibleIds.has(flow.to_id)
    ).map((flow) => ({ ...flow, active: activeIds.has(flow.to_id) })),
    processes: [],
    delegations: base.delegations.filter(
      (d) => d.dispatched_at <= clamped && (d.completed_at === null || d.completed_at <= clamped)
    ),
    kanban_tasks: base.kanban_tasks
      .filter((task) => task.created_at <= clamped)
      .map((task) => ({
        ...task,
        status:
          task.completed_at !== null && task.completed_at <= clamped
            ? 'done'
            : task.started_at !== null && task.started_at <= clamped
              ? 'in_progress'
              : task.status === 'done'
                ? 'todo'
                : task.status,
        session_id: task.session_id && visibleIds.has(task.session_id) ? task.session_id : null,
        worker_pid: null,
      })),
    cron_jobs: base.cron_jobs.map((job) => {
      const lastRun = toSecs(job.last_run_at);
      return {
        ...job,
        next_run_at: null,
        last_run_at: lastRun !== null && lastRun <= clamped ? job.last_run_at : null,
        last_status: lastRun !== null && lastRun <= clamped ? job.last_status : null,
        last_error: lastRun !== null && lastRun <= clamped ? job.last_error : null,
      };
    }),
    projects: base.projects,
    errors: base.errors
      .filter((err) => Math.floor(new Date(err.timestamp).getTime() / 1000) <= clamped)
      .slice(-40),
    events: base.events
      .filter((event) => Math.floor(new Date(event.timestamp).getTime() / 1000) <= clamped)
      .slice(-40),
    stats,
    collected_at: Math.floor(clamped),
  };
}
