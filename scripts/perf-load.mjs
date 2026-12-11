#!/usr/bin/env node
/**
 * Load fixtures for card t_34dd1855.
 *
 * Generates synthetic LabSnapshot-shaped payloads at 4 / 12 / 20 sessions
 * (plus chat histories of 50 / 200 / 500 messages for the SessionChatPanel
 * scroll test) and prints a size table. Payload shape mirrors
 * src/utils/demoSnapshot.ts so the KB numbers match what PerfOverlay shows
 * live in the "payload" row.
 *
 * Usage:
 *   node scripts/perf-load.mjs            # print table only
 *   node scripts/perf-load.mjs --out perf # also write JSON fixtures
 *
 * Live re-measure procedure (reproducible):
 *   1. npm run dev (or preview), open with ?perf=1 (demo feed, no bridge).
 *   2. Settings → Max Workstations = 8 / 12 / 20 for the three levels.
 *   3. Read FPS / GL calls / payload KB / tick ms off the PERF overlay;
 *      minimap row shows draws/s (expect 0/s fully idle).
 *   4. Chat test: open any session, load the 500-msg fixture via the
 *      SessionChatPanel "Load older" path and scroll — expect no jank.
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const LEVELS = [4, 12, 20];
const CHAT_SIZES = [50, 200, 500];

const STATUSES = ['working', 'tool_use', 'thinking', 'idle', 'idle', 'completed'];

function makeAgent(i, now) {
  const status = STATUSES[i % STATUSES.length];
  return {
    id: `sess-load-${i}`,
    name: `load-agent-${i}`,
    channel: 'load',
    role: 'worker',
    model: i % 2 === 0 ? 'anthropic/claude-sonnet-4.5' : 'openai/gpt-5.1-codex',
    parent_session_id: null,
    cwd: 'D:/Freelance-Jobs/hermes-labs',
    project_name: 'hermes-office-3d',
    project_color: '#38bdf8',
    status,
    current_tool: status === 'tool_use' ? 'terminal' : null,
    current_thought: `synthetic load agent ${i} doing ${status}`,
    title: `Load task ${i}`,
    message_count: 20 + i,
    tool_call_count: 8 + i,
    input_tokens: 40_000 + i * 1_000,
    output_tokens: 8_000 + i * 200,
    started_at: now - 3600,
    last_activity_at: now - i,
    has_active_lease: status !== 'idle' && status !== 'completed',
    has_error: false,
    last_error: null,
    active_processes: [],
    recent_steps: Array.from({ length: 4 }, (_, s) => ({
      id: i * 10 + s,
      role: s % 2 === 0 ? 'assistant' : 'tool',
      tool_name: s % 2 === 0 ? null : 'terminal',
      finish_reason: 'tool_calls',
      preview: `step ${s} of agent ${i}`,
      timestamp: now - s * 30,
    })),
  };
}

function makeSnapshot(sessionCount, now) {
  const agents = Array.from({ length: sessionCount }, (_, i) => makeAgent(i, now));
  const events = Array.from({ length: sessionCount * 4 }, (_, i) => ({
    timestamp: new Date((now - i * 7) * 1000).toISOString(),
    session_id: `sess-load-${i % sessionCount}`,
    kind: i % 3 === 0 ? 'tool' : 'api_call',
    summary: `synthetic event ${i}: terminal finished chunk ${i}`,
  }));
  const totalIn = agents.reduce((a, x) => a + x.input_tokens, 0);
  const totalOut = agents.reduce((a, x) => a + x.output_tokens, 0);
  return {
    hermes_home: 'perf-fixture',
    hermes_found: true,
    gateway: { running: true, pid: 1, version: 'perf', active_agents: sessionCount, updated_at: null, platforms: [] },
    agents,
    flows: [],
    processes: [],
    delegations: [],
    kanban_tasks: [],
    cron_jobs: [],
    projects: [],
    errors: [],
    events,
    stats: {
      total_sessions: sessionCount,
      total_messages: sessionCount * 20,
      total_tool_calls: sessionCount * 8,
      total_input_tokens: totalIn,
      total_output_tokens: totalOut,
      total_cache_read_tokens: 0,
      total_api_calls: sessionCount * 5,
      today_tokens: totalIn + totalOut,
      today_tool_calls: sessionCount * 8,
      in_flight_tokens: 0,
      model_breakdown: [],
    },
    collected_at: now,
    collect_ms: 2.5 + sessionCount * 0.4,
  };
}

function makeChat(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    role: i % 4 === 0 ? 'user' : 'assistant',
    content:
      i % 7 === 0
        ? '```ts\nconst x = 1;\n```\n\nSome **markdown** with `inline code` and https://example.com link.'
        : `Message ${i + 1}: lorem ipsum dolor sit amet, consectetur adipiscing elit.`,
    tool_name: null,
    timestamp: Date.now() / 1000 - (count - i) * 60,
  }));
}

const now = Math.floor(Date.now() / 1000);
const outDir = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
if (outDir) mkdirSync(outDir, { recursive: true });

console.log('sessions | snapshot KB | events');
console.log('-------- | ----------- | ------');
for (const n of LEVELS) {
  const snap = makeSnapshot(n, now);
  const kb = Buffer.byteLength(JSON.stringify(snap), 'utf8') / 1024;
  console.log(`${String(n).padStart(8)} | ${kb.toFixed(1).padStart(11)} | ${snap.events.length}`);
  if (outDir) writeFileSync(`${outDir}/snapshot-${n}sessions.json`, JSON.stringify(snap));
}
console.log('');
console.log('chat msgs | chat JSON KB | rendered bubbles (cap 200)');
console.log('--------- | ------------ | --------------------------');
for (const c of CHAT_SIZES) {
  const chat = makeChat(c);
  const kb = Buffer.byteLength(JSON.stringify(chat), 'utf8') / 1024;
  console.log(`${String(c).padStart(9)} | ${kb.toFixed(1).padStart(12)} | ${Math.min(c, 200)} + "Load older" button`);
  if (outDir) writeFileSync(`${outDir}/chat-${c}msgs.json`, JSON.stringify(chat));
}
