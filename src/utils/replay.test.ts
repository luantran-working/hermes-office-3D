import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LabSnapshot, LabTimeline } from '../types/hermes';
import { buildDemoTimeline, demoSnapshotAt } from './demoSnapshot';
import {
  REPLAY_SEEK_DEBOUNCE_MS,
  REPLAY_SPEEDS,
  REPLAY_TICK_MS,
  clampReplayAt,
  createReplayController,
  formatClock,
  hash01,
  hourTicks,
  minutesActivity,
  peakActivity,
  timelineProgress,
} from './replay';

const NOW = 1_765_000_000; // fixed unix second so the demo feed is reproducible

describe('replay helpers', () => {
  it('clamps the playhead inside the window', () => {
    expect(clampReplayAt(50, 100, 200)).toBe(100);
    expect(clampReplayAt(250, 100, 200)).toBe(200);
    expect(clampReplayAt(150, 100, 200)).toBe(150);
    expect(clampReplayAt(Number.NaN, 100, 200)).toBe(100);
  });

  it('formats HH:mm with zero padding', () => {
    const d = new Date(NOW * 1000);
    const expected = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    expect(formatClock(NOW, NOW)).toBe(expected);
    expect(formatClock(NOW, NOW)).toMatch(/^\d{2}:\d{2}$/);
  });

  it('adds the date when the replay point is not today', () => {
    expect(formatClock(NOW - 86_400, NOW)).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
    // Same day, different hour: still no date.
    expect(formatClock(NOW - 3_600, NOW)).toMatch(/^\d{2}:\d{2}$/);
  });

  it('produces five hour ticks for a 24h window', () => {
    const ticks = hourTicks({ from_ts: NOW - 86_400, to_ts: NOW });
    expect(ticks).toHaveLength(5);
    expect(ticks[0]).toBe(NOW - 86_400);
    expect(ticks[4]).toBe(NOW);
  });

  it('maps timestamps onto 0..1 progress', () => {
    expect(timelineProgress(NOW - 86_400, NOW - 86_400, NOW)).toBe(0);
    expect(timelineProgress(NOW, NOW - 86_400, NOW)).toBe(1);
    expect(timelineProgress(NOW - 43_200, NOW - 86_400, NOW)).toBeCloseTo(0.5, 5);
  });

  it('keeps the tick maths consistent with the speed presets', () => {
    expect(REPLAY_TICK_MS).toBe(500);
    expect(REPLAY_SPEEDS).toEqual([1, 8, 32]);
    // 32× advances 32 seconds of history per second of wall clock.
    expect((1000 / REPLAY_TICK_MS) * (REPLAY_TICK_MS / 1000) * 32).toBe(32);
  });

  it('hashes deterministically into [0,1)', () => {
    const first = hash01(12345);
    expect(first).toBe(hash01(12345));
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(1);
  });

  it('computes peak activity from minutes', () => {
    const minutes = [
      { ts: 0, messages: 1, tool_calls: 1, errors: 0, active_sessions: 1, tokens: 0 },
      { ts: 60, messages: 4, tool_calls: 3, errors: 0, active_sessions: 2, tokens: 0 },
    ];
    expect(minutesActivity(minutes[1])).toBe(7);
    expect(peakActivity(minutes)).toBe(7);
    expect(peakActivity([])).toBe(0);
  });
});

describe('buildDemoTimeline', () => {
  const timeline = buildDemoTimeline(NOW);
  const windowEnd = Math.floor(NOW / 600) * 600;

  it('covers every minute of the window', () => {
    expect(timeline.to_ts).toBe(windowEnd);
    expect(timeline.from_ts).toBe(windowEnd - 86_400);
    expect(timeline.minutes.length).toBe(1441);
    expect(timeline.minutes[0].ts).toBe(timeline.from_ts);
    expect(timeline.minutes[timeline.minutes.length - 1].ts).toBe(timeline.to_ts);
  });

  it('reports a digest that matches the buckets', () => {
    const messages = timeline.minutes.reduce((sum, minute) => sum + minute.messages, 0);
    const tools = timeline.minutes.reduce((sum, minute) => sum + minute.tool_calls, 0);
    expect(timeline.digest.messages).toBe(messages);
    expect(timeline.digest.tool_calls).toBe(tools);
    expect(timeline.digest.sessions).toBe(timeline.sessions.length);
    expect(timeline.digest.active_minutes).toBeGreaterThan(0);
    expect(timeline.digest.active_minutes).toBeLessThanOrEqual(timeline.minutes.length);
    expect(timeline.digest.busiest_minute_ts).toBeGreaterThanOrEqual(timeline.from_ts);
    expect(timeline.digest.busiest_minute_ts).toBeLessThanOrEqual(timeline.to_ts);
  });

  it('keeps markers inside the window and sorted', () => {
    expect(timeline.markers.length).toBeGreaterThan(5);
    expect(timeline.markers.length).toBeLessThanOrEqual(400);
    const timestamps = timeline.markers.map((marker) => marker.ts);
    expect([...timestamps].sort((a, b) => a - b)).toEqual(timestamps);
    expect(Math.min(...timestamps)).toBeGreaterThanOrEqual(timeline.from_ts);
    expect(Math.max(...timestamps)).toBeLessThanOrEqual(timeline.to_ts);
  });

  it('never reports an idle office at the busiest minute', () => {
    const busiest = timeline.minutes.find(
      (minute) => minute.ts === timeline.digest.busiest_minute_ts
    );
    expect(busiest).toBeDefined();
    expect(minutesActivity(busiest!)).toBeGreaterThan(0);
    expect(busiest!.active_sessions).toBeGreaterThan(0);
  });

  it('is reproducible for the same now', () => {
    const again = buildDemoTimeline(NOW);
    expect(again.minutes.map((minute) => minute.messages)).toEqual(
      timeline.minutes.map((minute) => minute.messages)
    );
    expect(again.digest).toEqual(timeline.digest);
    expect(again.markers.length).toBe(timeline.markers.length);
  });
});

describe('demoSnapshotAt', () => {
  const at = Math.floor(Date.now() / 1000) - 600;

  it('pins the snapshot to the requested instant', () => {
    const snapshot = demoSnapshotAt(at, 12);
    expect(snapshot.collected_at).toBe(at);
    expect(snapshot.gateway.pid).toBeNull();
    expect(snapshot.processes).toEqual([]);
    expect(snapshot.stats.in_flight_tokens).toBe(0);
    expect(snapshot.agents.length).toBeGreaterThan(0);
  });

  it('never shows a future session or a thinking agent', () => {
    const snapshot = demoSnapshotAt(at, 12);
    for (const agent of snapshot.agents) {
      expect(agent.started_at).toBeLessThanOrEqual(at);
      expect(agent.last_activity_at).toBeLessThanOrEqual(at);
      expect(agent.status).not.toBe('thinking');
      expect(agent.has_active_lease).toBe(false);
      expect(agent.active_processes).toEqual([]);
    }
  });

  it('drops kanban cards created after the instant and closes finished ones', () => {
    const snapshot = demoSnapshotAt(at, 12);
    for (const task of snapshot.kanban_tasks) {
      expect(task.created_at).toBeLessThanOrEqual(at);
      if (task.completed_at !== null && task.completed_at <= at) {
        expect(task.status).toBe('done');
      }
    }
  });

  it('keeps cron runs that already happened and hides the next schedule', () => {
    const snapshot = demoSnapshotAt(at, 12);
    for (const job of snapshot.cron_jobs) {
      expect(job.next_run_at).toBeNull();
      if (job.last_run_at !== null) {
        expect(new Date(job.last_run_at).getTime() / 1000).toBeLessThanOrEqual(at);
      }
    }
  });
});

/* ---------------------------------------------------------------------------
   Replay state machine — fake timers, injected loaders, no DOM, no network.
   `useReplayMode` drives exactly this controller, so the assertions below cover
   the shipped behaviour: debounced seeks, playback speed, teardown, staleness.
--------------------------------------------------------------------------- */

const WINDOW_FROM = NOW - 86_400;
const WINDOW_TO = NOW;

function makeTimeline(): LabTimeline {
  const minutes = [];
  for (let ts = WINDOW_FROM; ts <= WINDOW_TO; ts += 60) {
    minutes.push({ ts, messages: 2, tool_calls: 1, errors: 0, active_sessions: 1, tokens: 900 });
  }
  return {
    from_ts: WINDOW_FROM,
    to_ts: WINDOW_TO,
    minutes,
    markers: [
      { ts: WINDOW_FROM + 600, kind: 'session_start', label: 'worker', session_id: 's-1' },
      { ts: WINDOW_TO - 600, kind: 'card_done', label: 'ship replay', session_id: 's-1' },
    ],
    sessions: [
      {
        id: 's-1',
        name: 'worker',
        model: 'test-model',
        project_name: 'hermes-office-3d',
        started_at: WINDOW_FROM + 600,
        last_activity_at: WINDOW_TO - 60,
        ended_at: null,
        messages: 12,
        tool_calls: 6,
        tokens: 4_800,
      },
    ],
    digest: {
      sessions: 1,
      active_minutes: 240,
      messages: 480,
      tool_calls: 240,
      tokens: 216_000,
      cards_done: 1,
      cron_runs: 0,
      errors: 0,
      busiest_minute_ts: WINDOW_TO - 3_600,
    },
  };
}

/** Snapshot stub: the controller only cares about which instant it describes. */
function makeSnapshot(at: number): LabSnapshot {
  return {
    hermes_home: 'test://replay',
    hermes_found: true,
    gateway: {
      running: true,
      pid: null,
      version: 'test',
      active_agents: 1,
      updated_at: new Date(at * 1000).toISOString(),
      platforms: [],
    },
    agents: [],
    flows: [],
    processes: [],
    delegations: [],
    kanban_tasks: [],
    cron_jobs: [],
    projects: [],
    errors: [],
    events: [],
    stats: {
      total_sessions: 1,
      total_messages: 10,
      total_tool_calls: 5,
      total_input_tokens: 1_000,
      total_output_tokens: 200,
      total_cache_read_tokens: 0,
      total_api_calls: 10,
      today_tokens: 1_200,
      today_tool_calls: 5,
      in_flight_tokens: 0,
      model_breakdown: [],
    },
    collected_at: at,
  };
}

/** Loader whose responses the test resolves — in whichever order it likes. */
function pendingLoader() {
  const pending: Array<{ at: number; resolve: (snapshot: LabSnapshot) => void }> = [];
  const loadSnapshot = vi.fn(
    (at: number) =>
      new Promise<LabSnapshot>((resolve) => {
        pending.push({ at, resolve });
      })
  );
  return { loadSnapshot, pending };
}

/** Let the microtask queue drain under fake timers. */
const flush = () => vi.advanceTimersByTimeAsync(0);

describe('replay controller', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('composes a burst of arrow-key nudges instead of dropping to one step', async () => {
    const timeline = makeTimeline();
    const { loadSnapshot, pending } = pendingLoader();
    const controller = createReplayController({
      loadTimeline: () => Promise.resolve(timeline),
      loadSnapshot,
    });
    const startAt = WINDOW_TO - 3_600;
    controller.open(startAt);
    await flush();
    pending[0].resolve(makeSnapshot(startAt));
    await flush();

    controller.nudge(-300);
    controller.nudge(-300);
    controller.nudge(-300);
    expect(controller.getState().at).toBe(startAt - 900);

    // Debounce folds the burst into one fetch for the final position.
    await vi.advanceTimersByTimeAsync(REPLAY_SEEK_DEBOUNCE_MS);
    expect(loadSnapshot).toHaveBeenLastCalledWith(startAt - 900);

    // Clamped at the window edges, never past them.
    controller.nudge(-(WINDOW_TO * 2));
    expect(controller.getState().at).toBe(WINDOW_FROM);
  });

  it('opens on the timeline and rebuilds the snapshot for the playhead', async () => {
    const timeline = makeTimeline();
    const { loadSnapshot, pending } = pendingLoader();
    const controller = createReplayController({
      loadTimeline: () => Promise.resolve(timeline),
      loadSnapshot,
    });

    // Inactive: nothing is fetched at all.
    expect(loadSnapshot).not.toHaveBeenCalled();

    const startAt = WINDOW_TO - 7_200;
    controller.open(startAt);
    await flush();

    expect(controller.getState().active).toBe(true);
    expect(controller.getState().timeline).toEqual(timeline);
    expect(controller.getState().at).toBe(startAt);
    expect(loadSnapshot).toHaveBeenCalledTimes(1);
    expect(loadSnapshot).toHaveBeenCalledWith(startAt);

    pending[0].resolve(makeSnapshot(startAt));
    await flush();
    expect(controller.getState().snapshot?.collected_at).toBe(startAt);
    expect(controller.getState().loading).toBe(false);

    // Seeking moves the playhead now, the snapshot after the debounce.
    const seekAt = WINDOW_FROM + 3_600;
    controller.seek(seekAt);
    expect(controller.getState().at).toBe(seekAt);
    expect(controller.getState().snapshot?.collected_at).toBe(startAt); // stale kept
    expect(loadSnapshot).toHaveBeenCalledTimes(1); // debounced, not fired yet

    await vi.advanceTimersByTimeAsync(REPLAY_SEEK_DEBOUNCE_MS);
    expect(loadSnapshot).toHaveBeenCalledTimes(2);
    expect(loadSnapshot).toHaveBeenLastCalledWith(seekAt);

    pending[1].resolve(makeSnapshot(seekAt));
    await flush();
    expect(controller.getState().snapshot?.collected_at).toBe(seekAt);
  });

  it('plays faster at 32× than at 1×', async () => {
    const elapsedFrom = async (speed: 1 | 32) => {
      const controller = createReplayController({
        loadTimeline: () => Promise.resolve(makeTimeline()),
        loadSnapshot: (at) => Promise.resolve(makeSnapshot(at)),
      });
      const startAt = WINDOW_FROM + 3_600;
      controller.open(startAt);
      await flush();
      controller.setSpeed(speed);
      controller.togglePlay();
      expect(controller.getState().playing).toBe(true);
      await vi.advanceTimersByTimeAsync(REPLAY_TICK_MS * 4);
      controller.dispose();
      return controller.getState().at! - startAt;
    };

    const slow = await elapsedFrom(1);
    const fast = await elapsedFrom(32);

    // 4 ticks × 0.5 s × speed.
    expect(slow).toBeCloseTo(2, 5);
    expect(fast).toBeCloseTo(64, 5);
    expect(fast).toBeGreaterThan(slow);
  });

  it('stops playback on its own once it reaches now', async () => {
    const controller = createReplayController({
      loadTimeline: () => Promise.resolve(makeTimeline()),
      loadSnapshot: (at) => Promise.resolve(makeSnapshot(at)),
    });
    controller.open(WINDOW_TO - 5);
    await flush();
    controller.setSpeed(32);
    controller.togglePlay();

    await vi.advanceTimersByTimeAsync(REPLAY_TICK_MS);
    expect(controller.getState().at).toBe(WINDOW_TO);
    expect(controller.getState().playing).toBe(false);

    // Only the final "now" snapshot request may still be pending.
    await vi.advanceTimersByTimeAsync(REPLAY_TICK_MS * 4);
    expect(controller.getState().at).toBe(WINDOW_TO);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('close() drops back to inactive and clears every timer', async () => {
    const { loadSnapshot, pending } = pendingLoader();
    const controller = createReplayController({
      loadTimeline: () => Promise.resolve(makeTimeline()),
      loadSnapshot,
    });

    controller.open(WINDOW_TO - 3_600);
    await flush();
    pending[0].resolve(makeSnapshot(WINDOW_TO - 3_600));
    await flush();
    controller.togglePlay();
    expect(controller.getState().playing).toBe(true);

    const callsBeforeClose = loadSnapshot.mock.calls.length;
    controller.close();

    expect(controller.getState()).toMatchObject({
      active: false,
      playing: false,
      at: null,
      timeline: null,
      snapshot: null,
      loading: false,
    });
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(REPLAY_TICK_MS * 10);
    expect(loadSnapshot.mock.calls.length).toBe(callsBeforeClose);
    expect(controller.getState().at).toBeNull();
  });

  it('drops late snapshots that arrive after a newer seek', async () => {
    const { loadSnapshot, pending } = pendingLoader();
    const controller = createReplayController({
      loadTimeline: () => Promise.resolve(makeTimeline()),
      loadSnapshot,
    });

    controller.open(WINDOW_FROM + 3_600);
    await flush();
    pending[0].resolve(makeSnapshot(WINDOW_FROM + 3_600));
    await flush();

    const olderAt = WINDOW_FROM + 7_200;
    const newerAt = WINDOW_FROM + 10_800;

    controller.seek(olderAt);
    await vi.advanceTimersByTimeAsync(REPLAY_SEEK_DEBOUNCE_MS); // request 2 in flight
    controller.seek(newerAt);
    await vi.advanceTimersByTimeAsync(REPLAY_SEEK_DEBOUNCE_MS); // request 3 in flight
    expect(loadSnapshot.mock.calls.map(([at]) => at)).toEqual([
      WINDOW_FROM + 3_600,
      olderAt,
      newerAt,
    ]);

    // Newest response lands first, then the stale one shows up.
    pending[2].resolve(makeSnapshot(newerAt));
    await flush();
    expect(controller.getState().snapshot?.collected_at).toBe(newerAt);

    pending[1].resolve(makeSnapshot(olderAt));
    await flush();
    expect(controller.getState().snapshot?.collected_at).toBe(newerAt);
    expect(controller.getState().at).toBe(newerAt);
  });

  it('falls back to LIVE when the desktop/bridge source refuses', async () => {
    const onUnavailable = vi.fn();
    const controller = createReplayController({
      loadTimeline: () => Promise.reject(new Error('command not found')),
      loadSnapshot: () => Promise.reject(new Error('command not found')),
      onUnavailable,
    });

    controller.open();
    await flush();

    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(controller.getState().active).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('loads the timeline only once when open() is repeated', async () => {
    const loadTimeline = vi.fn(() => Promise.resolve(makeTimeline()));
    const controller = createReplayController({
      loadTimeline,
      loadSnapshot: (at) => Promise.resolve(makeSnapshot(at)),
    });

    controller.open();
    await flush();
    controller.open();
    await flush();

    expect(loadTimeline).toHaveBeenCalledTimes(1);
  });
});
