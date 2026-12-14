import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { LabSnapshot, LabTimeline } from '../types/hermes';
import {
  fetchBridgeSnapshotAt,
  fetchBridgeTimeline,
  resolveBridgeBase,
  type DataMode,
} from '../utils/snapshotSource';
import { buildDemoTimeline, demoSnapshotAt } from '../utils/demoSnapshot';
import {
  INITIAL_REPLAY_STATE,
  REPLAY_HOURS,
  createReplayController,
  type ReplayController,
  type ReplayControllerDeps,
  type ReplaySpeed,
  type ReplayState,
} from '../utils/replay';

/** Mirrors the Rust command surface: desktop invoke, bridge HTTP, demo feed. */
type ReplaySource = 'tauri' | 'bridge' | 'demo';

interface ReplayModeOptions {
  desktopRuntime: boolean;
  dataMode: DataMode;
  maxDesks: number;
  /**
   * The replay commands are missing (desktop build older than the feature) or
   * the bridge refused. The caller shows a toast; the feed stays live.
   */
  onUnavailable?: () => void;
}

export interface ReplayMode extends ReplayState {
  open: (at?: number) => void;
  close: () => void;
  seek: (at: number) => void;
  nudge: (deltaSecs: number) => void;
  togglePlay: () => void;
  setSpeed: (speed: ReplaySpeed) => void;
}

/**
 * Replay 24h (docs/replay-24h.md): loads the minute-bucket timeline, then
 * rebuilds `LabSnapshot` for the scrubbed instant.
 *
 * The state machine — debounced seeks, 500 ms ticks, dropping late responses,
 * timer teardown — lives in `createReplayController` so it can be unit tested
 * with fake timers and injected loaders. This hook only picks the data source
 * (Tauri command / bridge HTTP / demo) and mirrors that state into React.
 */
export function useReplayMode({
  desktopRuntime,
  dataMode,
  maxDesks,
  onUnavailable,
}: ReplayModeOptions): ReplayMode {
  const [state, setState] = useState<ReplayState>(INITIAL_REPLAY_STATE);
  const source: ReplaySource = desktopRuntime ? 'tauri' : dataMode === 'bridge' ? 'bridge' : 'demo';

  // Loaders are read at call time: switching bridge or maxDesks must not
  // rebuild the controller (that would reset the playhead mid-scrub).
  const depsRef = useRef<ReplayControllerDeps>({
    loadTimeline: () => Promise.reject(new Error('replay source not ready')),
    loadSnapshot: () => Promise.reject(new Error('replay source not ready')),
  });
  depsRef.current = {
    loadTimeline: (): Promise<LabTimeline> => {
      if (source === 'tauri') {
        return invoke<LabTimeline>('get_lab_timeline', { hours: REPLAY_HOURS });
      }
      if (source === 'bridge') return fetchBridgeTimeline(resolveBridgeBase(), REPLAY_HOURS);
      return Promise.resolve(buildDemoTimeline());
    },
    loadSnapshot: (at: number): Promise<LabSnapshot> => {
      if (source === 'tauri') return invoke<LabSnapshot>('get_lab_snapshot_at', { at, maxDesks });
      if (source === 'bridge') return fetchBridgeSnapshotAt(resolveBridgeBase(), at);
      return Promise.resolve(demoSnapshotAt(at, maxDesks));
    },
    // The demo feed cannot fail, so a failed demo load never kicks us to LIVE.
    onUnavailable: source === 'demo' ? undefined : onUnavailable,
  };

  const controllerRef = useRef<ReplayController | null>(null);
  if (controllerRef.current === null) {
    controllerRef.current = createReplayController({
      loadTimeline: () => depsRef.current.loadTimeline(),
      loadSnapshot: (at) => depsRef.current.loadSnapshot(at),
      onUnavailable: () => depsRef.current.onUnavailable?.(),
    });
  }
  const controller = controllerRef.current;

  useEffect(() => {
    setState(controller.getState());
    const unsubscribe = controller.subscribe(setState);
    return () => {
      unsubscribe();
      controller.dispose();
    };
  }, [controller]);

  const open = useCallback((at?: number) => controller.open(at), [controller]);
  const close = useCallback(() => controller.close(), [controller]);
  const seek = useCallback((at: number) => controller.seek(at), [controller]);
  const nudge = useCallback((deltaSecs: number) => controller.nudge(deltaSecs), [controller]);
  const togglePlay = useCallback(() => controller.togglePlay(), [controller]);
  const setSpeed = useCallback((speed: ReplaySpeed) => controller.setSpeed(speed), [controller]);

  return { ...state, open, close, seek, nudge, togglePlay, setSpeed };
}
