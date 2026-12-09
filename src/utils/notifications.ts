import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';
import { isTauriEnv } from './snapshotSource';

export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    if (isTauriEnv()) {
      let granted = await isPermissionGranted();
      if (!granted) {
        const res = await requestPermission();
        granted = res === 'granted';
      }
      return granted;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') return true;
      if (Notification.permission === 'default') {
        const res = await Notification.requestPermission();
        return res === 'granted';
      }
    }
  } catch {
    // Ignore permission errors in sandboxed WebViews
  }
  return false;
}

export async function dispatchOsNotification(
  title: string,
  body: string,
  onBrowserClick?: () => void
): Promise<void> {
  try {
    if (isTauriEnv()) {
      const granted = await isPermissionGranted();
      if (!granted) return;
      sendNotification({ title, body });
      return;
    }

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      const note = new Notification(title, { body });
      if (onBrowserClick) {
        note.onclick = () => {
          window.focus();
          onBrowserClick();
        };
      }
    }
  } catch {
    // Ignore platform notification restriction errors
  }
}
