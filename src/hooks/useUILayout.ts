import { Dispatch, SetStateAction, useCallback, useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { CameraPreset } from '../types/hermes';
import type { LabSettings } from '../utils/settingsStorage';

/** Window width + the <900px "compact" breakpoint, kept in sync on resize. */
export function useViewport() {
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1440 : window.innerWidth
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return { viewportWidth, compactViewport: viewportWidth < 900 };
}

interface FullscreenOptions {
  tauriAvailable: boolean;
  settings: LabSettings;
  setSettings: Dispatch<SetStateAction<LabSettings>>;
}

/** Fullscreen toggle that works in both the Tauri window and the browser. */
export function useFullscreen({ tauriAvailable, settings, setSettings }: FullscreenOptions) {
  const setFullscreenMode = useCallback(
    async (next: boolean) => {
      setSettings((prev) => (prev.fullscreen === next ? prev : { ...prev, fullscreen: next }));
      try {
        if (tauriAvailable) {
          await getCurrentWindow().setFullscreen(next);
        } else if (next) {
          if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
          }
        } else if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch (err) {
        console.error('Failed to change fullscreen mode:', err);
      }
    },
    [tauriAvailable, setSettings]
  );

  const toggleFullscreen = useCallback(() => {
    void setFullscreenMode(!settings.fullscreen);
  }, [setFullscreenMode, settings.fullscreen]);

  useEffect(() => {
    if (tauriAvailable) {
      const appWindow = getCurrentWindow();
      if (settings.fullscreen) {
        appWindow
          .isFullscreen()
          .then((cur) => {
            if (!cur) return appWindow.setFullscreen(true);
            return undefined;
          })
          .catch(console.error);
      }

      let unlistenResize: (() => void) | undefined;
      appWindow
        .onResized(() => {
          appWindow
            .isFullscreen()
            .then((cur) => {
              setSettings((prev) => (prev.fullscreen === cur ? prev : { ...prev, fullscreen: cur }));
            })
            .catch(() => {});
        })
        .then((unlisten) => {
          unlistenResize = unlisten;
        })
        .catch(() => {});

      return () => {
        if (unlistenResize) unlistenResize();
      };
    }

    const onFullscreenChange = () => {
      const cur = Boolean(document.fullscreenElement);
      setSettings((prev) => (prev.fullscreen === cur ? prev : { ...prev, fullscreen: cur }));
    };
    onFullscreenChange();
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tauriAvailable]);

  return { setFullscreenMode, toggleFullscreen };
}

interface HotkeysOptions {
  setSettings: Dispatch<SetStateAction<LabSettings>>;
  onCameraPreset: (preset: Exclude<CameraPreset, 'focus'>) => void;
  toggleFullscreen: () => void;
  effectiveTheme: 'light' | 'dark';
  paletteOpen: boolean;
  settingsOpen: boolean;
  boardOpen: boolean;
  launchOpen: boolean;
  terminalFocusAgentId: string | null;
  onToggleReplay: () => void;
  setPaletteOpen: Dispatch<SetStateAction<boolean>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setBoardOpen: Dispatch<SetStateAction<boolean>>;
  setLaunchOpen: Dispatch<SetStateAction<boolean>>;
  setTerminalFocusAgentId: Dispatch<SetStateAction<string | null>>;
  setSelectedAgentId: Dispatch<SetStateAction<string | null>>;
}

/** Global keyboard shortcuts (Ctrl+K palette, F11, 1-5 camera, t/h/m/r, Esc). */
export function useGlobalHotkeys({
  setSettings,
  onCameraPreset,
  toggleFullscreen,
  effectiveTheme,
  paletteOpen,
  settingsOpen,
  boardOpen,
  launchOpen,
  terminalFocusAgentId,
  onToggleReplay,
  setPaletteOpen,
  setSettingsOpen,
  setBoardOpen,
  setLaunchOpen,
  setTerminalFocusAgentId,
  setSelectedAgentId,
}: HotkeysOptions) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (e.key === 'F11') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Replay 24h: ignored while a dialog owns the screen, same gate as Esc.
      const modalOpen =
        paletteOpen || settingsOpen || boardOpen || launchOpen || terminalFocusAgentId !== null;

      if (e.key.toLowerCase() === 'r' && !modalOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
        onToggleReplay();
        return;
      }

      if (e.key === '1') onCameraPreset('overview');
      else if (e.key === '2') onCameraPreset('top');
      else if (e.key === '3') onCameraPreset('core');
      else if (e.key === '4') onCameraPreset('telemetry');
      else if (e.key === '5') onCameraPreset('cron');
      else if (e.key.toLowerCase() === 't') {
        setSettings((prev) => ({
          ...prev,
          themeSchedule: 'manual',
          theme: effectiveTheme === 'dark' ? 'light' : 'dark',
        }));
      } else if (e.code === 'Space') {
        e.preventDefault();
        setSettings((prev) => ({ ...prev, autoRotate: !prev.autoRotate }));
      } else if (e.key.toLowerCase() === 'h') {
        setSettings((prev) => ({ ...prev, showHudPanels: !prev.showHudPanels }));
      } else if (e.key.toLowerCase() === 'm') {
        setSettings((prev) => ({ ...prev, showMinimap: !prev.showMinimap }));
      } else if (e.key.toLowerCase() === 'p') {
        setSettings((prev) => ({ ...prev, showPerfOverlay: !prev.showPerfOverlay }));
      } else if (e.key.toLowerCase() === 'b') {
        setBoardOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (terminalFocusAgentId) {
          setTerminalFocusAgentId(null);
          return;
        }
        if (launchOpen) {
          setLaunchOpen(false);
          return;
        }
        if (boardOpen) {
          setBoardOpen(false);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        setSelectedAgentId(null);
        onCameraPreset('overview');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onCameraPreset,
    toggleFullscreen,
    effectiveTheme,
    paletteOpen,
    settingsOpen,
    boardOpen,
    launchOpen,
    terminalFocusAgentId,
    onToggleReplay,
    setSettings,
    setPaletteOpen,
    setSettingsOpen,
    setBoardOpen,
    setLaunchOpen,
    setTerminalFocusAgentId,
    setSelectedAgentId,
  ]);
}
