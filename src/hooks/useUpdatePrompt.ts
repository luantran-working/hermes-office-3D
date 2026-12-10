import { useCallback, useEffect, useState } from 'react';
import { checkForUpdate } from '../utils/updater';
import {
  readDismissedUpdateVersion,
  shouldPromptUpdate,
  writeDismissedUpdateVersion,
  type AvailableUpdate,
} from '../utils/updatePrompt';

/**
 * Launch-time update probe: shows the update dialog when a newer build is
 * published (once per version — "Later" is remembered). Dev probe: open the dev
 * server with ?update=1 to inspect the dialog without a real release.
 */
export function useUpdatePrompt(desktopRuntime: boolean) {
  const [pendingUpdate, setPendingUpdate] = useState<AvailableUpdate | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!new URLSearchParams(window.location.search).has('update')) return;
    setPendingUpdate({
      status: 'available',
      version: '0.1.6',
      currentVersion: '0.1.5',
      notes: 'Fix: the 3D office now loads reliably on every launch\nNew: this update dialog appears as soon as a newer build is published',
      update: {} as AvailableUpdate['update'],
    });
  }, []);

  useEffect(() => {
    if (!desktopRuntime) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      checkForUpdate()
        .then((result) => {
          if (cancelled) return;
          if (!shouldPromptUpdate(result, readDismissedUpdateVersion())) return;
          setPendingUpdate(result);
        })
        .catch(() => {
          // offline / updater endpoint unreachable — stay quiet on startup
        });
    }, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [desktopRuntime]);

  const dismissUpdate = useCallback(() => {
    setPendingUpdate((cur) => {
      if (cur) writeDismissedUpdateVersion(cur.version);
      return null;
    });
  }, []);

  return { pendingUpdate, dismissUpdate };
}
