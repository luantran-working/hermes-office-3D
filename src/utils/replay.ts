import type { LabSnapshot, LabTimeline, ReplayMarkerKind, ReplayMinute } from '../types/hermes';

/** Window the replay bar covers, and how far back `open()` parks the playhead. */
export const REPLAY_HOURS = 24;
export const REPLAY_DEFAULT_LOOKBACK_SECS = 600;
/** Playback ticks every 500 ms and advances `0.5 * speed` seconds. */
export const REPLAY_TICK_MS = 500;
export const REPLAY_SPEEDS = [1, 8, 32] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

/** Marker colours shared by the canvas chart and (potentially) a legend. */
export const REPLAY_MARKER_COLORS: Record<string, string> = {
  session_start: '#38bdf8',
  session_end: '#64748b',
  card_done: '#10b981',
  card_started: '#f59e0b',
  cron_run: '#818cf8',
  error: '#ef4444',
};

export function markerColor(kind: ReplayMarkerKind | string): string {
  return REPLAY_MARKER_COLORS[kind] ?? '#94a3b8';
}

export function clampReplayAt(at: number, fromTs: number, toTs: number): number {
  if (!Number.isFinite(at)) return fromTs;
  if (toTs <= fromTs) return fromTs;
  return Math.min(toTs, Math.max(fromTs, at));
}

/**
 * `HH:mm` in the operator's local clock — no locale surprises in a mono label.
 * Pass `referenceSecs` (the window end) so a replay stitched past midnight reads
 * `HH:mm` for today and `dd/mm HH:mm` for yesterday instead of a bare hour that
 * looks like "now".
 */
export function formatClock(unixSecs: number, referenceSecs?: number): string {
  const d = new Date(unixSecs * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ref = new Date((referenceSecs ?? Date.now() / 1000) * 1000);
  const sameDay =
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate();
  if (sameDay) return `${hh}:${mm}`;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hh}:${mm}`;
}

/** Fraction (0..1) of the way through the window, for the playhead position. */
export function timelineProgress(at: number, fromTs: number, toTs: number): number {
  if (toTs <= fromTs) return 1;
  const clamped = Math.min(toTs, Math.max(fromTs, at));
  return (clamped - fromTs) / (toTs - fromTs);
}

export function minutesActivity(minute: ReplayMinute): number {
  return minute.messages + minute.tool_calls;
}

/** Busiest minute in the window (0 activity still yields the first bucket). */
export function peakActivity(minutes: ReplayMinute[]): number {
  let peak = 0;
  for (const minute of minutes) {
    const load = minutesActivity(minute);
    if (load > peak) peak = load;
  }
  return peak;
}

/**
 * Hour ticks for the axis: 0h/6h/12h/18h/24h over a rolling window. Timestamps
 * come from the timeline itself so a 72h window still lands on the right spots.
 */
export function hourTicks(timeline: Pick<LabTimeline, 'from_ts' | 'to_ts'>, stepHours = 6): number[] {
  const span = timeline.to_ts - timeline.from_ts;
  if (span <= 0) return [timeline.from_ts];
  const stepSecs = stepHours * 3600;
  const ticks: number[] = [];
  for (let offset = 0; offset < span; offset += stepSecs) {
    ticks.push(timeline.from_ts + offset);
  }
  ticks.push(timeline.to_ts);
  return ticks;
}

/** Stable pseudo-random in [0,1) so demo data looks organic but reproducible. */
export function hash01(seed: number): number {
  let x = seed | 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/* ---------------------------------------------------------------------------
   Replay state machine

   All network/timer logic lives here, not in the React hook: the hook only
   mirrors this state into `useState`. That keeps the tricky parts (debounced
   seeks, 500 ms playback ticks, dropping late responses) testable with fake
   timers and injected loaders, with no DOM and no real fetch/invoke.
--------------------------------------------------------------------------- */

/** Seek bursts (playback ticks, arrow-key scrubbing) settle before we fetch. */
export const REPLAY_SEEK_DEBOUNCE_MS = 150;

export interface ReplayState {
  active: boolean;
  /** Playhead position, unix seconds. Null until the timeline lands. */
  at: number | null;
  playing: boolean;
  speed: ReplaySpeed;
  timeline: LabTimeline | null;
  /** Reconstructed snapshot for `at`; the previous one is kept while loading. */
  snapshot: LabSnapshot | null;
  loading: boolean;
}

export const INITIAL_REPLAY_STATE: ReplayState = {
  active: false,
  at: null,
  playing: false,
  speed: 1,
  timeline: null,
  snapshot: null,
  loading: false,
};

export interface ReplayControllerDeps {
  /** Desktop `invoke('get_lab_timeline')`, bridge `GET /api/timeline`, or demo. */
  loadTimeline: () => Promise<LabTimeline>;
  /** Desktop `invoke('get_lab_snapshot_at')`, bridge `GET /api/snapshot?at=`, or demo. */
  loadSnapshot: (at: number) => Promise<LabSnapshot>;
  /**
   * Present when the source can genuinely fail (Tauri command missing, bridge
   * refused). The demo source never fails, so it is omitted there.
   */
  onUnavailable?: (message?: string) => void;
}

export interface ReplayController {
  getState: () => ReplayState;
  subscribe: (listener: (state: ReplayState) => void) => () => void;
  open: (at?: number) => void;
  close: () => void;
  seek: (at: number) => void;
  /**
   * Relative move for keyboard scrubbing. Goes through the controller's own
   * `state.at` so a burst of key events in one frame composes instead of all
   * resolving against a stale prop.
   */
  nudge: (deltaSecs: number) => void;
  togglePlay: () => void;
  setSpeed: (speed: ReplaySpeed) => void;
  /** Stops every timer and drops in-flight responses (unmount). */
  dispose: () => void;
}

export function createReplayController(deps: ReplayControllerDeps): ReplayController {
  let state = INITIAL_REPLAY_STATE;
  const listeners = new Set<(state: ReplayState) => void>();
  /** Bumped on close/dispose so nothing from an older session can land. */
  let timelineSeq = 0;
  /** Monotonic request id — a late response never overwrites a newer playhead. */
  let snapshotSeq = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let playTimer: ReturnType<typeof setInterval> | undefined;

  const patch = (next: Partial<ReplayState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener(state));
  };

  const clearDebounce = () => {
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
      debounceTimer = undefined;
    }
  };

  const stopPlayback = () => {
    if (playTimer !== undefined) {
      clearInterval(playTimer);
      playTimer = undefined;
    }
  };

  /** Every timer off, playhead reset, in-flight responses invalidated. */
  const reset = () => {
    clearDebounce();
    stopPlayback();
    timelineSeq += 1;
    snapshotSeq += 1;
    patch({ ...INITIAL_REPLAY_STATE, speed: state.speed });
  };

  const failToLive = (message?: string) => {
    reset();
    deps.onUnavailable?.(message);
  };

  const requestSnapshot = (delayMs = REPLAY_SEEK_DEBOUNCE_MS) => {
    clearDebounce();
    if (!state.active || state.at === null) return;
    const request = (snapshotSeq += 1);
    const target = state.at;
    patch({ loading: true });
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined;
      deps
        .loadSnapshot(target)
        .then((snapshot) => {
          // Out-of-order or a closed replay: drop it on the floor.
          if (request !== snapshotSeq || !state.active) return;
          patch({ snapshot, loading: false });
        })
        .catch(() => {
          if (request !== snapshotSeq) return;
          if (deps.onUnavailable) {
            failToLive();
            return;
          }
          patch({ loading: false });
        });
    }, delayMs);
  };

  const startPlayback = () => {
    if (playTimer !== undefined || !state.timeline) return;
    const timeline = state.timeline;
    if (state.at === null || state.at >= timeline.to_ts - 1) {
      patch({ at: timeline.from_ts });
    }
    playTimer = setInterval(() => {
      if (!state.active || !state.timeline || state.at === null) {
        stopPlayback();
        return;
      }
      const next = state.at + (REPLAY_TICK_MS / 1000) * state.speed;
      if (next >= state.timeline.to_ts) {
        // Caught up with "now": park on the last bucket and stop.
        stopPlayback();
        patch({ at: state.timeline.to_ts, playing: false });
        requestSnapshot(0);
        return;
      }
      patch({ at: next });
      requestSnapshot();
    }, REPLAY_TICK_MS);
  };

  return {
    getState: () => state,

    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    open: (seekTo) => {
      if (state.active) {
        // Re-opening with a target just moves the playhead.
        if (seekTo !== undefined && state.timeline) {
          const clamped = clampReplayAt(seekTo, state.timeline.from_ts, state.timeline.to_ts);
          patch({ at: clamped, playing: false });
          requestSnapshot();
        }
        return;
      }
      const request = (timelineSeq += 1);
      patch({ active: true, playing: false, loading: true, at: seekTo ?? null });
      deps
        .loadTimeline()
        .then((timeline) => {
          if (request !== timelineSeq || !state.active) return;
          if (!timeline || !Array.isArray(timeline.minutes) || timeline.minutes.length === 0) {
            throw new Error('empty replay timeline');
          }
          const target = clampReplayAt(
            seekTo ?? timeline.to_ts - REPLAY_DEFAULT_LOOKBACK_SECS,
            timeline.from_ts,
            timeline.to_ts
          );
          patch({ timeline, at: target });
          requestSnapshot(0);
        })
        .catch(() => {
          if (request !== timelineSeq) return;
          failToLive();
        });
    },

    close: () => reset(),

    seek: (at) => {
      if (!state.active || !state.timeline) return;
      const clamped = clampReplayAt(at, state.timeline.from_ts, state.timeline.to_ts);
      if (clamped === state.at) return;
      patch({ at: clamped });
      requestSnapshot();
    },

    nudge: (deltaSecs) => {
      if (!state.active || !state.timeline || state.at === null) return;
      const target = clampReplayAt(
        state.at + deltaSecs,
        state.timeline.from_ts,
        state.timeline.to_ts
      );
      if (target === state.at) return;
      patch({ at: target });
      requestSnapshot();
    },

    togglePlay: () => {
      if (!state.active || !state.timeline) return;
      if (state.playing) {
        stopPlayback();
        patch({ playing: false });
        return;
      }
      patch({ playing: true });
      startPlayback();
    },

    setSpeed: (speed) => {
      if (REPLAY_SPEEDS.includes(speed) && speed !== state.speed) patch({ speed });
    },

    dispose: () => {
      clearDebounce();
      stopPlayback();
      timelineSeq += 1;
      snapshotSeq += 1;
      listeners.clear();
    },
  };
}
