import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { LabSnapshot } from '../types/hermes';
import { shareSnapshot } from '../utils/snapshotShare';
import {
  bridgeCandidates,
  fetchBridgeSnapshot,
  probeBridge,
  resolveBridgeBase,
  resolveBridgeToken,
  startDemoFeed,
  subscribeBridge,
  type DataMode,
} from '../utils/snapshotSource';

export const EMPTY_SNAPSHOT: LabSnapshot = {
  hermes_home: 'Connecting to local Hermes...',
  hermes_found: false,
  gateway: {
    running: false,
    pid: null,
    version: null,
    active_agents: 0,
    updated_at: null,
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
    total_sessions: 0,
    total_messages: 0,
    total_tool_calls: 0,
    total_input_tokens: 0,
    total_output_tokens: 0,
    total_cache_read_tokens: 0,
    total_api_calls: 0,
    today_tokens: 0,
    today_tool_calls: 0,
    in_flight_tokens: 0,
    model_breakdown: [],
  },
  collected_at: 0,
};

export type FeedStatus = 'live' | 'polling' | 'lost' | 'demo';

interface SnapshotFeedOptions {
  desktopRuntime: boolean;
  maxDesks: number;
  onError?: (message: string) => void;
}

/**
 * Owns the telemetry pipeline: the Tauri event feed on desktop, the Tailscale
 * HTTP bridge (live or polling) in the browser/Android shell, and the simulated
 * demo feed when no bridge is reachable. Also owns the bridge settings state
 * used by the Settings modal and the manual refresh path.
 */
export function useSnapshotFeed({ desktopRuntime, maxDesks, onError }: SnapshotFeedOptions) {
  const [snapshot, setSnapshot] = useState<LabSnapshot>(EMPTY_SNAPSHOT);
  const [dataMode, setDataMode] = useState<DataMode>(desktopRuntime ? 'tauri' : 'demo');
  const [feedStatus, setFeedStatus] = useState<FeedStatus>(desktopRuntime ? 'live' : 'demo');
  const [bridgeBase, setBridgeBase] = useState(() => resolveBridgeBase());
  const [bridgeInput, setBridgeInput] = useState(() => resolveBridgeBase());
  const [bridgeTokenInput, setBridgeTokenInput] = useState(() => resolveBridgeToken());
  const [desktopBridgeToken, setDesktopBridgeToken] = useState('');
  const [feedEpoch, setFeedEpoch] = useState(0);

  // Structural sharing (t_4afcbdb9): reuse previous slice references when the
  // payload is unchanged so downstream memo() boundaries actually hold.
  const applySnapshot = useCallback((next: LabSnapshot) => {
    setSnapshot((prev) => (prev === next ? prev : shareSnapshot(prev, next)));
  }, []);

  // Desktop: native command + event stream from the Rust side.
  useEffect(() => {
    if (!desktopRuntime) return;

    let unlistenFn: (() => void) | undefined;
    invoke<LabSnapshot>('get_lab_snapshot', { maxDesks })
      .then((snap) => applySnapshot(snap))
      .catch((err) => console.error('Failed to fetch initial lab snapshot:', err));

    listen<LabSnapshot>('lab-snapshot', (event) => {
      applySnapshot(event.payload);
    })
      .then((unlisten) => {
        unlistenFn = unlisten;
      })
      .catch((err) => console.error('Failed to listen lab-snapshot:', err));

    return () => {
      if (unlistenFn) unlistenFn();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktopRuntime]);

  // Browser preview / Android shell: read telemetry from the desktop bridge over Tailscale
  useEffect(() => {
    if (desktopRuntime) return;
    let disposed = false;
    let stop: (() => void) | undefined;

    const connect = async () => {
      let base = resolveBridgeBase();
      let reachable = await probeBridge(base);
      if (!reachable) {
        for (const candidate of bridgeCandidates()) {
          if (disposed) return;
          if (candidate === base) continue;
          if (await probeBridge(candidate)) {
            base = candidate;
            reachable = true;
            break;
          }
        }
      }
      if (disposed) return;
      setBridgeBase(base);
      if (reachable) {
        setDataMode('bridge');
        setFeedStatus('live');
        try {
          const initial = await fetchBridgeSnapshot(base);
          if (!disposed) applySnapshot(initial);
        } catch {
          // stream subscription retries
        }
        stop = subscribeBridge(
          base,
          (next) => {
            if (!disposed) applySnapshot(next);
          },
          (status) => {
            if (!disposed) setFeedStatus(status);
          }
        );
      } else {
        setDataMode('demo');
        setFeedStatus('demo');
        stop = startDemoFeed((next) => {
          if (!disposed) applySnapshot(next);
        });
      }
    };

    void connect();
    return () => {
      disposed = true;
      if (stop) stop();
    };
  }, [desktopRuntime, feedEpoch, applySnapshot]);

  // Desktop bridge token for authenticated bridge calls
  useEffect(() => {
    if (!desktopRuntime) return;
    invoke<string>('get_bridge_token')
      .then((tok) => setDesktopBridgeToken(tok))
      .catch(() => {});
  }, [desktopRuntime]);

  // Bridge settings are read from storage when (re)connecting, so applying a
  // new base/token just bumps the epoch instead of duplicating the effects.
  const applyBridge = useCallback(() => {
    setBridgeBase(resolveBridgeBase());
    setFeedEpoch((prev) => prev + 1);
  }, []);

  const refresh = useCallback(() => {
    if (desktopRuntime) {
      invoke<LabSnapshot>('get_lab_snapshot', { maxDesks })
        .then((snap) => applySnapshot(snap))
        .catch(console.error);
      return;
    }
    if (dataMode === 'bridge') {
      fetchBridgeSnapshot(resolveBridgeBase())
        .then((snap) => applySnapshot(snap))
        .catch((err) => onError?.(String(err)));
      return;
    }
    setSnapshot((prev) => prev);
  }, [desktopRuntime, dataMode, maxDesks, onError, applySnapshot]);

  return {
    snapshot,
    setSnapshot,
    dataMode,
    feedStatus,
    bridgeBase,
    bridgeInput,
    setBridgeInput,
    bridgeTokenInput,
    setBridgeTokenInput,
    desktopBridgeToken,
    setDesktopBridgeToken,
    refresh,
    applyBridge,
  };
}
