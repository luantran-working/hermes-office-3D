import type { LabSnapshot, LabTimeline } from '../types/hermes';
import { advanceDemoSnapshot, buildDemoSnapshot } from './demoSnapshot';

export type DataMode = 'tauri' | 'bridge' | 'demo';

const BRIDGE_KEY = 'hermes-office-3d:bridge-url';
const BRIDGE_TOKEN_KEY = 'hermes-office-3d:bridge-token';
/** Pre-rename keys — migrated forward on first read so saved bridge config survives. */
const LEGACY_BRIDGE_KEY = 'hermes-labs:bridge-url';
const LEGACY_BRIDGE_TOKEN_KEY = 'hermes-labs:bridge-token';

function readStored(key: string, legacyKey: string): string | null {
  const current = window.localStorage.getItem(key);
  if (current !== null) return current;
  const legacy = window.localStorage.getItem(legacyKey);
  if (legacy === null) return null;
  try {
    window.localStorage.setItem(key, legacy);
    window.localStorage.removeItem(legacyKey);
  } catch {
    // ignore storage errors — fall back to the legacy value we already read
  }
  return legacy;
}
const DEFAULT_PROBE_TIMEOUT_MS = 2500;
const DEMO_TICK_MS = 1500;
const BRIDGE_POLL_MS = 1500;

export function resolveBridgeToken(): string {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('token');
    if (fromQuery !== null) return fromQuery.trim();
    return (readStored(BRIDGE_TOKEN_KEY, LEGACY_BRIDGE_TOKEN_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function persistBridgeToken(raw: string): void {
  try {
    const trimmed = raw.trim();
    if (trimmed) window.localStorage.setItem(BRIDGE_TOKEN_KEY, trimmed);
    else window.localStorage.removeItem(BRIDGE_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function normalizeBase(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '/' || trimmed === 'same-origin') return '';
  const withoutSlash = trimmed.replace(/\/+$/, '');
  if (/^https?:\/\//i.test(withoutSlash)) return withoutSlash;
  return `http://${withoutSlash}`;
}

/**
 * Bridge origin precedence: `?bridge=` query → localStorage → build-time
 * `VITE_BRIDGE_URL` → same origin (empty string). Same origin is what the
 * Tailscale preview uses, since vite preview proxies `/api` to the desktop app.
 */
export function resolveBridgeBase(): string {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('bridge');
    if (fromQuery !== null) return normalizeBase(fromQuery);
    const stored = readStored(BRIDGE_KEY, LEGACY_BRIDGE_KEY);
    if (stored) return normalizeBase(stored);
  } catch {
    // private mode / storage disabled — fall through to build-time default
  }
  const fromEnv = (import.meta.env.VITE_BRIDGE_URL as string | undefined) ?? '';
  return normalizeBase(fromEnv);
}

export function persistBridgeBase(raw: string): void {
  try {
    const normalized = normalizeBase(raw);
    if (normalized) window.localStorage.setItem(BRIDGE_KEY, normalized);
    else window.localStorage.removeItem(BRIDGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function describeBridgeBase(base: string): string {
  return base || `${window.location.origin} (same origin)`;
}

/**
 * Bases to probe in order: explicit override (query/localStorage), then the
 * build-time default (used by the Android build), then same-origin (the
 * Tailscale preview, where vite proxies `/api` to the desktop bridge).
 */
export function bridgeCandidates(): string[] {
  const list: string[] = [];
  const push = (value: string) => {
    if (!list.includes(value)) list.push(value);
  };

  try {
    const fromQuery = new URLSearchParams(window.location.search).get('bridge');
    if (fromQuery !== null) push(normalizeBase(fromQuery));
    const stored = window.localStorage.getItem(BRIDGE_KEY);
    if (stored) push(normalizeBase(stored));
  } catch {
    // storage blocked — keep going with build-time / same-origin
  }

  push(normalizeBase((import.meta.env.VITE_BRIDGE_URL as string | undefined) ?? ''));
  push('');
  return list;
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probeBridge(base: string): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${base}/api/health`, DEFAULT_PROBE_TIMEOUT_MS);
    if (!res.ok) return false;
    const body = (await res.json()) as { ok?: boolean };
    return body?.ok === true;
  } catch {
    return false;
  }
}

export async function fetchBridgeSnapshot(base: string): Promise<LabSnapshot> {
  const res = await fetchWithTimeout(`${base}/api/snapshot`, 5000);
  if (!res.ok) throw new Error(`bridge responded ${res.status}`);
  return (await res.json()) as LabSnapshot;
}

/** Historical minute buckets + markers for the Replay 24h bar. */
export async function fetchBridgeTimeline(base: string, hours = 24): Promise<LabTimeline> {
  const res = await fetchWithTimeout(`${base}/api/timeline?hours=${hours}`, 8000);
  if (!res.ok) throw new Error(`bridge responded ${res.status}`);
  return (await res.json()) as LabTimeline;
}

/** Reconstructed snapshot at a unix second (`/api/snapshot?at=`). */
export async function fetchBridgeSnapshotAt(base: string, at: number): Promise<LabSnapshot> {
  const res = await fetchWithTimeout(`${base}/api/snapshot?at=${Math.round(at)}`, 8000);
  if (!res.ok) throw new Error(`bridge responded ${res.status}`);
  return (await res.json()) as LabSnapshot;
}

/**
 * Live feed from the desktop bridge: SSE first, automatic polling fallback if
 * EventSource is blocked (some WebViews) or the stream keeps dropping.
 */
export function subscribeBridge(
  base: string,
  onSnapshot: (snapshot: LabSnapshot) => void,
  onStatus?: (status: 'live' | 'polling' | 'lost') => void
): () => void {
  let disposed = false;
  let pollTimer: number | undefined;
  let source: EventSource | undefined;

  const startPolling = () => {
    if (disposed || pollTimer !== undefined) return;
    onStatus?.('polling');
    const poll = async () => {
      try {
        const snapshot = await fetchBridgeSnapshot(base);
        if (!disposed) onSnapshot(snapshot);
      } catch {
        onStatus?.('lost');
      }
    };
    void poll();
    pollTimer = window.setInterval(poll, BRIDGE_POLL_MS);
  };

  const stopPolling = () => {
    if (pollTimer !== undefined) {
      window.clearInterval(pollTimer);
      pollTimer = undefined;
    }
  };

  if (typeof EventSource !== 'undefined') {
    try {
      source = new EventSource(`${base}/api/stream`);
      let failures = 0;
      source.onopen = () => {
        failures = 0;
        stopPolling();
        onStatus?.('live');
      };
      source.onmessage = (event) => {
        try {
          onSnapshot(JSON.parse(event.data) as LabSnapshot);
          onStatus?.('live');
        } catch {
          // ignore malformed frame
        }
      };
      source.onerror = () => {
        failures += 1;
        if (failures >= 2) {
          source?.close();
          source = undefined;
          startPolling();
        }
      };
    } catch {
      startPolling();
    }
  } else {
    startPolling();
  }

  // Kick the UI immediately instead of waiting for the first frame.
  fetchBridgeSnapshot(base)
    .then((snapshot) => {
      if (!disposed) onSnapshot(snapshot);
    })
    .catch(() => onStatus?.('lost'));

  return () => {
    disposed = true;
    stopPolling();
    source?.close();
  };
}

/** Simulated feed so the lab still looks alive without a desktop bridge. */
export function startDemoFeed(onSnapshot: (snapshot: LabSnapshot) => void): () => void {
  let snapshot = buildDemoSnapshot();
  onSnapshot(snapshot);
  const timer = window.setInterval(() => {
    snapshot = advanceDemoSnapshot(snapshot);
    onSnapshot(snapshot);
  }, DEMO_TICK_MS);
  return () => window.clearInterval(timer);
}
