import type { UpdateCheckResult } from './updater';

/**
 * Small, dependency-free helpers for the launch-time update prompt.
 *
 * The prompt must be testable without a DOM, so storage access is injected and
 * every read is guarded: the desktop webview always has localStorage, but the
 * unit tests (node env) and the Android shell might not.
 */

export const UPDATE_DISMISS_KEY = 'hermes-office-3d:update-dismissed';

export type AvailableUpdate = Extract<UpdateCheckResult, { status: 'available' }>;

/** Minimal shape we need from `localStorage` so tests can pass a stub. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function isAvailableUpdate(result: UpdateCheckResult): result is AvailableUpdate {
  return result.status === 'available';
}

/**
 * True when the checker found a newer build that the user has not dismissed
 * yet. Dismissing is sticky per version, so the dialog does not nag on every
 * launch but does show up again for the next release.
 */
export function shouldPromptUpdate(
  result: UpdateCheckResult,
  dismissedVersion: string | null
): result is AvailableUpdate {
  if (!isAvailableUpdate(result)) return false;
  if (!result.version) return false;
  return result.version !== dismissedVersion;
}

/** Persisted "later" choice for a specific version, if any. */
export function readDismissedUpdateVersion(storage?: KeyValueStorage | null): string | null {
  const store = storage ?? defaultStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(UPDATE_DISMISS_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function writeDismissedUpdateVersion(
  version: string | null,
  storage?: KeyValueStorage | null
): void {
  const store = storage ?? defaultStorage();
  if (!store) return;
  try {
    if (!version) store.removeItem(UPDATE_DISMISS_KEY);
    else store.setItem(UPDATE_DISMISS_KEY, version);
  } catch {
    /* private mode / quota — the prompt simply shows again next launch */
  }
}

function defaultStorage(): KeyValueStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}
