import { Dispatch, MutableRefObject, SetStateAction, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { AgentNode, CameraPreset } from '../types/hermes';
import type { LabSettings } from '../utils/settingsStorage';
import type { Translations } from '../utils/i18n';
import { playInteractionSfx } from '../utils/soundEffects';
import type { useVoiceAnnouncer } from './useVoiceAnnouncer';
import type { ChatLaunchRequest } from '../components/hud/SessionChatPanel';

type SayVoice = ReturnType<typeof useVoiceAnnouncer>['sayVoice'];

export type RequestedTab =
  | 'inspector'
  | 'chat'
  | 'telemetry'
  | 'board'
  | 'tree'
  | 'stream'
  | 'procs'
  | null;

export type MobileSheetTab = 'roster' | 'inspector';

interface LabCallbacksOptions {
  settings: LabSettings;
  setSettings: Dispatch<SetStateAction<LabSettings>>;
  desktopRuntime: boolean;
  compactViewport: boolean;
  effectiveTheme: 'light' | 'dark';
  alertVol: number;
  sayVoice: SayVoice;
  showToast: (msg: string) => void;
  tr: Translations;
  captureFnRef: MutableRefObject<(() => Promise<Blob | null>) | null>;
  setSelectedAgentId: Dispatch<SetStateAction<string | null>>;
  setCameraPreset: Dispatch<SetStateAction<CameraPreset>>;
  setMobileSheetTab: Dispatch<SetStateAction<MobileSheetTab>>;
  setRequestedTab: Dispatch<SetStateAction<RequestedTab>>;
  setPaletteOpen: Dispatch<SetStateAction<boolean>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setBoardOpen: Dispatch<SetStateAction<boolean>>;
  setLaunchOpen: Dispatch<SetStateAction<boolean>>;
  setTerminalFocusAgentId: Dispatch<SetStateAction<string | null>>;
  setSceneReady: Dispatch<SetStateAction<boolean>>;
  setLaunchRequest: Dispatch<SetStateAction<ChatLaunchRequest | null>>;
}

/**
 * Stable UI callbacks for the HUD, scene and modals. Kept out of App so the
 * memoised HUD panels keep referential equality across 400ms telemetry ticks.
 */
export function useLabCallbacks({
  settings,
  setSettings,
  desktopRuntime,
  compactViewport,
  effectiveTheme,
  alertVol,
  sayVoice,
  showToast,
  tr,
  captureFnRef,
  setSelectedAgentId,
  setCameraPreset,
  setMobileSheetTab,
  setRequestedTab,
  setPaletteOpen,
  setSettingsOpen,
  setBoardOpen,
  setLaunchOpen,
  setTerminalFocusAgentId,
  setSceneReady,
  setLaunchRequest,
}: LabCallbacksOptions) {
  const handleCameraPreset = useCallback(
    (preset: Exclude<CameraPreset, 'focus'>) => {
      setCameraPreset(preset);
      setSettings((prev) => ({ ...prev, cameraPreset: preset }));
    },
    [setCameraPreset, setSettings]
  );

  const handleSelectAgent = useCallback(
    (id: string | null) => {
      setSelectedAgentId(id);
      if (id) {
        setCameraPreset('focus');
        if (compactViewport) {
          setMobileSheetTab('inspector');
        }
      }
    },
    [compactViewport, setSelectedAgentId, setCameraPreset, setMobileSheetTab]
  );

  const handleCaptureScreenshot = useCallback(async () => {
    if (!captureFnRef.current) return;
    const blob = await captureFnRef.current();
    if (!blob) return;
    try {
      if (desktopRuntime) {
        const buf = await blob.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buf));
        const savedPath = await invoke<string>('save_lab_screenshot', { bytes });
        showToast(tr.screenshotSavedMsg(savedPath));
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hermes-office-3d-${Date.now()}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      showToast(String(err));
    }
  }, [captureFnRef, desktopRuntime, showToast, tr]);

  const handleInspectTerminal = useCallback(
    (id: string) => setTerminalFocusAgentId(id),
    [setTerminalFocusAgentId]
  );
  const handleFocusTelemetry = useCallback(() => handleCameraPreset('telemetry'), [handleCameraPreset]);
  const handleFocusCron = useCallback(() => handleCameraPreset('cron'), [handleCameraPreset]);
  const handleFocusKanban = useCallback(() => handleCameraPreset('kanban'), [handleCameraPreset]);
  const handleFocusCore = useCallback(() => handleCameraPreset('core'), [handleCameraPreset]);
  const handleRegisterCapture = useCallback(
    (fn: () => Promise<Blob | null>) => {
      captureFnRef.current = fn;
    },
    [captureFnRef]
  );
  const handleSceneReady = useCallback(() => setSceneReady(true), [setSceneReady]);
  const handleClearSelection = useCallback(() => {
    setSelectedAgentId(null);
    handleCameraPreset('overview');
  }, [handleCameraPreset, setSelectedAgentId]);
  const handleConsumeRequestedTab = useCallback(() => setRequestedTab(null), [setRequestedTab]);
  const handleConsumeLaunchRequest = useCallback(() => setLaunchRequest(null), [setLaunchRequest]);
  const handleOpenNewModal = useCallback(() => setLaunchOpen(true), [setLaunchOpen]);
  const handleChangeMaxDesks = useCallback(
    (n: 8 | 12 | 20) => setSettings((prev) => ({ ...prev, maxDesks: n })),
    [setSettings]
  );
  const handleToggleHideIdle = useCallback(
    () => setSettings((prev) => ({ ...prev, hideIdle: !prev.hideIdle })),
    [setSettings]
  );
  const handleHideMinimap = useCallback(
    () => setSettings((prev) => ({ ...prev, showMinimap: false })),
    [setSettings]
  );
  const handleToggleAutoRotate = useCallback(
    () => setSettings((prev) => ({ ...prev, autoRotate: !prev.autoRotate })),
    [setSettings]
  );
  const handleToggleTheme = useCallback(
    () =>
      setSettings((prev) => ({
        ...prev,
        themeSchedule: 'manual',
        theme: effectiveTheme === 'dark' ? 'light' : 'dark',
      })),
    [effectiveTheme, setSettings]
  );
  const handleToggleLanguage = useCallback(
    () =>
      setSettings((prev) => ({
        ...prev,
        language: prev.language === 'en' ? 'vi' : 'en',
      })),
    [setSettings]
  );
  const handleToggleHud = useCallback(
    () => setSettings((prev) => ({ ...prev, showHudPanels: !prev.showHudPanels })),
    [setSettings]
  );
  const handleOpenPalette = useCallback(() => setPaletteOpen(true), [setPaletteOpen]);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), [setSettingsOpen]);
  const handleOpenBoard = useCallback(() => setBoardOpen(true), [setBoardOpen]);
  const handleCloseBoard = useCallback(() => setBoardOpen(false), [setBoardOpen]);

  const handleInteractBookshelf = useCallback(() => {
    setSettings((prev) => ({ ...prev, showHudPanels: true }));
    if (compactViewport) setMobileSheetTab('inspector');
    setRequestedTab('stream');
    showToast('Logs & Knowledge Inspector');
  }, [compactViewport, showToast, setSettings, setMobileSheetTab, setRequestedTab]);

  const handleInteractSfx = useCallback(
    (kind: 'click' | 'coffee' | 'restroom' | 'cat' | 'dog' | 'core') => {
      playInteractionSfx(kind, alertVol > 0.01 ? alertVol : settings.soundEnabled ? 0.55 : 0);
      if (kind === 'cat') sayVoice('pet_cat', {}, 2, { chatterCooldownMs: 5000 });
      else if (kind === 'dog') sayVoice('pet_dog', {}, 4, { chatterCooldownMs: 5000 });
      else if (kind === 'core') sayVoice('core', {}, 1, { chatterCooldownMs: 6000 });
      else if (kind === 'coffee') sayVoice('coffee', { agent: 'Lab Barista' }, 6, { chatterCooldownMs: 6000 });
      else if (kind === 'restroom') sayVoice('restroom', { agent: 'Team member' }, 7, { chatterCooldownMs: 6000 });
    },
    [alertVol, settings.soundEnabled, sayVoice]
  );

  const handleAgentBreak = useCallback(
    (kind: 'coffee' | 'restroom', ag: AgentNode) => {
      playInteractionSfx(kind, alertVol * 0.6);
      sayVoice(kind, { agent: ag.name }, ag.id.charCodeAt(0), { chatterCooldownMs: 12000 });
    },
    [alertVol, sayVoice]
  );

  return {
    handleCameraPreset,
    handleSelectAgent,
    handleCaptureScreenshot,
    handleInspectTerminal,
    handleFocusTelemetry,
    handleFocusCron,
    handleFocusKanban,
    handleFocusCore,
    handleRegisterCapture,
    handleSceneReady,
    handleClearSelection,
    handleConsumeRequestedTab,
    handleConsumeLaunchRequest,
    handleOpenNewModal,
    handleChangeMaxDesks,
    handleToggleHideIdle,
    handleHideMinimap,
    handleToggleAutoRotate,
    handleToggleTheme,
    handleToggleLanguage,
    handleToggleHud,
    handleOpenPalette,
    handleOpenSettings,
    handleOpenBoard,
    handleCloseBoard,
    handleInteractBookshelf,
    handleInteractSfx,
    handleAgentBreak,
  };
}
