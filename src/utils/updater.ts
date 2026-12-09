import type { Update } from '@tauri-apps/plugin-updater';

/**
 * Auto-update helpers built on `tauri-plugin-updater`.
 *
 * The plugins are only present in the desktop (Tauri) build, so every entry
 * point degrades to `{ status: 'unavailable' }` on the web preview instead of
 * throwing. Imports stay dynamic so the web bundle never hard-fails when the
 * IPC layer is missing.
 */

export type UpdateCheckResult =
  | { status: 'unavailable' }
  | { status: 'current'; version: string }
  | { status: 'available'; version: string; currentVersion: string; notes?: string; update: Update }
  | { status: 'error'; message: string };

export function isUpdaterSupported(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function getAppVersion(): Promise<string | null> {
  if (!isUpdaterSupported()) return null;
  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    return await getVersion();
  } catch {
    return null;
  }
}

export async function checkForUpdate(): Promise<UpdateCheckResult> {
  if (!isUpdaterSupported()) return { status: 'unavailable' };
  try {
    const [{ check }, { getVersion }] = await Promise.all([
      import('@tauri-apps/plugin-updater'),
      import('@tauri-apps/api/app'),
    ]);
    const currentVersion = await getVersion();
    const update = await check();
    if (!update) return { status: 'current', version: currentVersion };
    return {
      status: 'available',
      version: update.version,
      currentVersion: update.currentVersion ?? currentVersion,
      notes: update.body,
      update,
    };
  } catch (err) {
    return { status: 'error', message: String(err) };
  }
}

export type UpdateProgress = { downloaded: number; total: number | null; percent: number };

/**
 * Download + install a previously checked update, then relaunch the app so the
 * new build takes over. `onProgress` receives 0–100 percentages.
 */
export async function downloadAndInstallUpdate(
  update: Update,
  onProgress: (progress: UpdateProgress) => void
): Promise<void> {
  let total: number | null = null;
  let downloaded = 0;

  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') {
      total = event.data.contentLength ?? null;
      downloaded = 0;
      onProgress({ downloaded, total, percent: 0 });
      return;
    }
    if (event.event === 'Progress') {
      downloaded += event.data.chunkLength;
      const percent = total ? Math.min(100, Math.round((downloaded / total) * 100)) : 0;
      onProgress({ downloaded, total, percent });
      return;
    }
    onProgress({ downloaded, total, percent: 100 });
  });

  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}
