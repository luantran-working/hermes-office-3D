import {
  Dispatch,
  SetStateAction,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Activity,
  Bell,
  BellRing,
  Camera,
  Clock,
  CloudRain,
  Compass,
  EyeOff,
  Focus,
  Gauge,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Maximize2,
  Monitor,
  MessageSquare,
  Mic,
  Minimize2,
  Navigation,
  PartyPopper,
  PawPrint,
  Plane,
  Download,
  Radio,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  Shield,
  Sliders,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { Translations } from '../../utils/i18n';
import { ensureNotificationPermission } from '../../utils/notifications';
import {
  DEFAULT_LAB_SETTINGS,
  AutoFocusAgentSetting,
  BubbleDensitySetting,
  CameraModeSetting,
  DetailLevelSetting,
  GraphicsQualitySetting,
  LabSettings,
} from '../../utils/settingsStorage';
import {
  describeBridgeBase,
  persistBridgeBase,
  persistBridgeToken,
  resolveBridgeBase,
  type DataMode,
} from '../../utils/snapshotSource';
import {
  EnglishVoiceOption,
  playDataTransmission,
  playInteractionSfx,
  playNotificationChime,
  playTypingBurst,
  speakAgentAnnouncement,
  unlockAudioContext,
} from '../../utils/soundEffects';
import { buildVoiceLine } from '../../utils/voiceLines';
import { useModalA11y } from '../../hooks/useModalA11y';
import {
  checkForUpdate,
  downloadAndInstallUpdate,
  getAppVersion,
  isUpdaterSupported,
  type UpdateCheckResult,
} from '../../utils/updater';

type GeneralGroup = 'scene' | 'camera' | 'workstations' | 'hud' | 'effects';

interface SliderSettingProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}

function SliderSetting({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: SliderSettingProps) {
  return (
    <div className="setting-row" style={{ cursor: 'default' }}>
      <label htmlFor={id} className="setting-label">
        {label}
      </label>
      <div className="setting-slider-control">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={display}
          className="volume-slider"
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className="volume-val mono" aria-hidden="true">
          {display}
        </span>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  tr: Translations;
  settings: LabSettings;
  setSettings: Dispatch<SetStateAction<LabSettings>>;
  settingsTab: 'general' | 'audio' | 'system';
  setSettingsTab: (t: 'general' | 'audio' | 'system') => void;
  voices: EnglishVoiceOption[];
  typingVol: number;
  dataFlowVol: number;
  alertVol: number;
  voiceVol: number;
  desktopRuntime: boolean;
  dataMode: DataMode;
  hermesHome: string;
  bridgeBase: string;
  bridgeInput: string;
  bridgeTokenInput: string;
  desktopBridgeToken: string;
  onChangeBridgeInput: (v: string) => void;
  onChangeBridgeTokenInput: (v: string) => void;
  onChangeDesktopBridgeToken: (v: string) => void;
  onApplyBridge: () => void;
  onToggleFullscreen: () => void;
  onCaptureScreenshot: () => void;
  onRefresh: () => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export function SettingsModal({
  tr,
  settings,
  setSettings,
  settingsTab,
  setSettingsTab,
  voices,
  typingVol,
  dataFlowVol,
  alertVol,
  voiceVol,
  desktopRuntime,
  dataMode,
  hermesHome,
  bridgeBase,
  bridgeInput,
  bridgeTokenInput,
  desktopBridgeToken,
  onChangeBridgeInput,
  onChangeBridgeTokenInput,
  onChangeDesktopBridgeToken,
  onApplyBridge,
  onToggleFullscreen,
  onCaptureScreenshot,
  onRefresh,
  onToast,
  onClose,
}: SettingsModalProps) {
  const updaterAvailable = desktopRuntime && isUpdaterSupported();
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(dialogRef, onClose);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckResult | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updatePercent, setUpdatePercent] = useState<number | null>(null);
  const [generalGroup, setGeneralGroup] = useState<GeneralGroup>('scene');
  const generalTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const generalGroups: { id: GeneralGroup; label: string; short: string }[] = [
    { id: 'scene', label: tr.settingGroupScene, short: tr.settingGroupSceneShort },
    { id: 'camera', label: tr.settingGroupCamera, short: tr.settingGroupCamera },
    {
      id: 'workstations',
      label: tr.settingGroupWorkstations,
      short: tr.settingGroupWorkstationsShort,
    },
    { id: 'hud', label: tr.settingGroupHud, short: tr.settingGroupHudShort },
    { id: 'effects', label: tr.settingGroupEffects, short: tr.settingGroupEffects },
  ];

  const handleGroupKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    const last = generalGroups.length - 1;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    if (next === null) return;
    event.preventDefault();
    setGeneralGroup(generalGroups[next].id);
    generalTabRefs.current[next]?.focus();
  };

  useEffect(() => {
    if (!updaterAvailable) return;
    let cancelled = false;
    getAppVersion().then((v) => {
      if (!cancelled) setAppVersion(v);
    });
    return () => {
      cancelled = true;
    };
  }, [updaterAvailable]);

  const handleCheckUpdates = async () => {
    if (updateBusy) return;
    setUpdateBusy(true);
    setUpdatePercent(null);
    setUpdateCheck(null);
    const result = await checkForUpdate();
    if (result.status === 'available') setAppVersion(result.currentVersion);
    setUpdateCheck(result);
    setUpdateBusy(false);
  };

  const handleInstallUpdate = async () => {
    if (updateCheck?.status !== 'available' || updateBusy) return;
    setUpdateBusy(true);
    setUpdatePercent(0);
    try {
      await downloadAndInstallUpdate(updateCheck.update, (progress) => {
        setUpdatePercent(progress.percent);
      });
      onToast(tr.settingUpdateRestart);
    } catch (err) {
      setUpdatePercent(null);
      setUpdateBusy(false);
      setUpdateCheck({ status: 'error', message: String(err) });
      onToast(tr.settingUpdateError(String(err)));
    }
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog-modal"
        role="dialog"
        aria-modal="true"
        aria-label={tr.settingsTitle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div className="settings-title">
            <Settings size={15} color="#0ea5e9" />
            {tr.settingsTitle}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Esc"
            aria-label={tr.closeDialog}
          >
            <X size={13} />
          </button>
        </div>

        <div className="dialog-tabs" role="tablist" aria-label={tr.settingsTitle}>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'general'}
            className={`dialog-tab-btn ${settingsTab === 'general' ? 'active' : ''}`}
            onClick={() => setSettingsTab('general')}
          >
            <Sliders size={13} /> {tr.tabSettingsGeneral}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'audio'}
            className={`dialog-tab-btn ${settingsTab === 'audio' ? 'active' : ''}`}
            onClick={() => setSettingsTab('audio')}
          >
            <Volume2 size={13} /> {tr.tabSettingsAudio}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'system'}
            className={`dialog-tab-btn ${settingsTab === 'system' ? 'active' : ''}`}
            onClick={() => setSettingsTab('system')}
          >
            <Server size={13} /> {tr.tabSettingsSystem}
          </button>
        </div>

        {settingsTab === 'general' && (
          <>
            <div
              className="settings-subtabs"
              role="tablist"
              aria-label={tr.settingGroupsLabel}
            >
              {generalGroups.map((group, index) => (
                <button
                  key={group.id}
                  ref={(element) => {
                    generalTabRefs.current[index] = element;
                  }}
                  type="button"
                  role="tab"
                  id={`settings-subtab-${group.id}`}
                  aria-selected={generalGroup === group.id}
                  aria-controls={`settings-panel-${group.id}`}
                  aria-label={group.label}
                  tabIndex={generalGroup === group.id ? 0 : -1}
                  title={group.label}
                  className={`settings-subtab ${generalGroup === group.id ? 'active' : ''}`}
                  onClick={() => setGeneralGroup(group.id)}
                  onKeyDown={(event) => handleGroupKeyDown(event, index)}
                >
                  {group.short}
                </button>
              ))}
            </div>

            <div
              className="settings-panel"
              role="tabpanel"
              id={`settings-panel-${generalGroup}`}
              aria-labelledby={`settings-subtab-${generalGroup}`}
            >
              {generalGroup === 'scene' && (
                <>
                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.showDrone}
                    onClick={() => setSettings((prev) => ({ ...prev, showDrone: !prev.showDrone }))}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Plane size={14} color="#38bdf8" /> {tr.settingDrone}
                    </span>
                    <span className={`toggle-pill ${settings.showDrone ? 'on' : ''}`} />
                  </button>

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.showDecor}
                    onClick={() => setSettings((prev) => ({ ...prev, showDecor: !prev.showDecor }))}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <ImageIcon size={14} color="#a78bfa" /> {tr.settingDecor}
                    </span>
                    <span className={`toggle-pill ${settings.showDecor ? 'on' : ''}`} />
                  </button>

                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <CloudRain size={14} color="#38bdf8" /> {tr.settingWeather}
                    </span>
                    <div className="segmented-group" role="group" aria-label={tr.settingWeather}>
                      <button
                        type="button"
                        className={`seg-btn ${settings.weatherEffect === 'clear' ? 'active' : ''}`}
                        aria-pressed={settings.weatherEffect === 'clear'}
                        style={{ padding: '3px 8px', fontSize: '10.5px' }}
                        onClick={() => setSettings((prev) => ({ ...prev, weatherEffect: 'clear' }))}
                      >
                        {tr.weatherClear}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${settings.weatherEffect === 'rain' ? 'active' : ''}`}
                        aria-pressed={settings.weatherEffect === 'rain'}
                        style={{ padding: '3px 8px', fontSize: '10.5px' }}
                        onClick={() => setSettings((prev) => ({ ...prev, weatherEffect: 'rain' }))}
                      >
                        {tr.weatherRain}
                      </button>
                    </div>
                  </div>

                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Clock size={14} color="#38bdf8" /> {tr.settingThemeSchedule}
                    </span>
                    <div
                      className="segmented-group"
                      role="group"
                      aria-label={tr.settingThemeSchedule}
                    >
                      <button
                        type="button"
                        className={`seg-btn ${settings.themeSchedule === 'manual' ? 'active' : ''}`}
                        aria-pressed={settings.themeSchedule === 'manual'}
                        style={{ padding: '3px 8px', fontSize: '10.5px' }}
                        onClick={() => setSettings((prev) => ({ ...prev, themeSchedule: 'manual' }))}
                      >
                        {tr.scheduleManual}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${settings.themeSchedule === 'auto_clock' ? 'active' : ''}`}
                        aria-pressed={settings.themeSchedule === 'auto_clock'}
                        style={{ padding: '3px 8px', fontSize: '10.5px' }}
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, themeSchedule: 'auto_clock' }))
                        }
                      >
                        {tr.scheduleAutoClock}
                      </button>
                    </div>
                  </div>

                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Gauge size={14} color="#818cf8" /> {tr.settingGraphicsQuality}
                    </span>
                    <div
                      className="segmented-group"
                      role="group"
                      aria-label={tr.settingGraphicsQuality}
                    >
                      {(
                        [
                          ['auto', tr.qualityAuto],
                          ['high', tr.qualityHigh],
                          ['balanced', tr.qualityBalanced],
                          ['lite', tr.qualityLite],
                        ] as [GraphicsQualitySetting, string][]
                      ).map(([qKey, qLabel]) => (
                        <button
                          key={qKey}
                          type="button"
                          className={`seg-btn ${settings.graphicsQuality === qKey ? 'active' : ''}`}
                          aria-pressed={settings.graphicsQuality === qKey}
                          style={{ padding: '3px 7px', fontSize: '10.5px' }}
                          onClick={() => setSettings((prev) => ({ ...prev, graphicsQuality: qKey }))}
                        >
                          {qLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {generalGroup === 'camera' && (
                <>
                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Camera size={14} color="#f59e0b" /> {tr.settingCameraMode}
                    </span>
                    <div
                      className="segmented-group"
                      role="group"
                      aria-label={tr.settingCameraMode}
                    >
                      {(
                        [
                          ['3d', tr.cameraMode3d],
                          ['2d', tr.cameraMode2d],
                        ] as [CameraModeSetting, string][]
                      ).map(([modeKey, modeLabel]) => (
                        <button
                          key={modeKey}
                          type="button"
                          className={`seg-btn ${settings.cameraMode === modeKey ? 'active' : ''}`}
                          aria-pressed={settings.cameraMode === modeKey}
                          style={{ padding: '3px 8px', fontSize: '10.5px' }}
                          onClick={() =>
                            setSettings((prev) => ({ ...prev, cameraMode: modeKey }))
                          }
                        >
                          {modeLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                  {settings.cameraMode === '2d' && (
                    <p
                      style={{
                        margin: '-2px 0 2px',
                        fontSize: '11px',
                        lineHeight: 1.4,
                        color: 'var(--text-muted, #94a3b8)',
                      }}
                    >
                      {tr.cameraMode2dHint}
                    </p>
                  )}

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.followCam}
                    onClick={() => setSettings((prev) => ({ ...prev, followCam: !prev.followCam }))}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Navigation size={14} color="#10b981" /> {tr.settingFollowCam}
                    </span>
                    <span className={`toggle-pill ${settings.followCam ? 'on' : ''}`} />
                  </button>

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.autoFocusEnabled}
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        autoFocusEnabled: !prev.autoFocusEnabled,
                      }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Focus size={14} color="#38bdf8" /> {tr.settingAutoFocusEnabled}
                    </span>
                    <span className={`toggle-pill ${settings.autoFocusEnabled ? 'on' : ''}`} />
                  </button>

                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Focus size={14} color="#f472b6" /> {tr.settingAutoFocus}
                    </span>
                    <div className="segmented-group" role="group" aria-label={tr.settingAutoFocus}>
                      {(
                        [
                          ['off', tr.autoFocusOff],
                          ['errors', tr.autoFocusErrors],
                          ['tasks', tr.autoFocusTasks],
                        ] as [AutoFocusAgentSetting, string][]
                      ).map(([modeKey, modeLabel]) => (
                        <button
                          key={modeKey}
                          type="button"
                          className={`seg-btn ${settings.autoFocusAgent === modeKey ? 'active' : ''}`}
                          aria-pressed={settings.autoFocusAgent === modeKey}
                          style={{ padding: '3px 8px', fontSize: '10.5px' }}
                          onClick={() => setSettings((prev) => ({ ...prev, autoFocusAgent: modeKey }))}
                        >
                          {modeLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <SliderSetting
                    id="set-camera-focus-speed"
                    label={tr.settingCameraFocusSpeed}
                    value={settings.cameraFocusSpeed}
                    min={1}
                    max={12}
                    step={0.5}
                    display={`${settings.cameraFocusSpeed.toFixed(1)}×`}
                    onChange={(value) =>
                      setSettings((prev) => ({
                        ...prev,
                        cameraFocusSpeed: Math.round(value * 10) / 10,
                      }))
                    }
                  />

                  <SliderSetting
                    id="set-auto-focus-delay"
                    label={tr.settingAutoFocusDelay}
                    value={settings.autoFocusDelayMs}
                    min={1000}
                    max={15000}
                    step={500}
                    display={`${(settings.autoFocusDelayMs / 1000).toFixed(1)} s`}
                    onChange={(value) =>
                      setSettings((prev) => ({ ...prev, autoFocusDelayMs: value }))
                    }
                  />

                  <SliderSetting
                    id="set-camera-rotate-speed"
                    label={tr.settingCameraRotateSpeed}
                    value={settings.cameraRotateSpeed}
                    min={0.1}
                    max={3}
                    step={0.05}
                    display={`${settings.cameraRotateSpeed.toFixed(2)}×`}
                    onChange={(value) =>
                      setSettings((prev) => ({
                        ...prev,
                        cameraRotateSpeed: Math.round(value * 100) / 100,
                      }))
                    }
                  />

                  <SliderSetting
                    id="set-zoom-sensitivity"
                    label={tr.settingZoomSensitivity}
                    value={settings.zoomSensitivity}
                    min={0.2}
                    max={2}
                    step={0.05}
                    display={`${settings.zoomSensitivity.toFixed(2)}×`}
                    onChange={(value) =>
                      setSettings((prev) => ({
                        ...prev,
                        zoomSensitivity: Math.round(value * 100) / 100,
                      }))
                    }
                  />

                  <SliderSetting
                    id="set-pitch-limit"
                    label={tr.settingPitchLimit}
                    value={settings.pitchLimit}
                    min={30}
                    max={89}
                    step={1}
                    display={`${settings.pitchLimit}°`}
                    onChange={(value) =>
                      setSettings((prev) => ({ ...prev, pitchLimit: value }))
                    }
                  />
                </>
              )}

              {generalGroup === 'workstations' && (
                <>
                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <label
                      className="setting-label"
                      htmlFor="set-max-desks"
                      style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                    >
                      <Monitor size={14} color="#818cf8" /> {tr.settingMaxDesks}
                    </label>
                    <div className="segmented-group" role="group" aria-label={tr.settingMaxDesks}>
                      {([8, 12, 20] as const).map((n) => (
                        <button
                          key={n}
                          id={n === 8 ? 'set-max-desks' : undefined}
                          type="button"
                          className={`seg-btn mono ${settings.maxDesks === n ? 'active' : ''}`}
                          aria-pressed={settings.maxDesks === n}
                          style={{ padding: '3px 9px', fontSize: '11.5px' }}
                          onClick={() => setSettings((prev) => ({ ...prev, maxDesks: n }))}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.hideIdle}
                    onClick={() => setSettings((prev) => ({ ...prev, hideIdle: !prev.hideIdle }))}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <EyeOff size={14} color="#94a3b8" /> {tr.settingHideIdle}
                    </span>
                    <span className={`toggle-pill ${settings.hideIdle ? 'on' : ''}`} />
                  </button>

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.showMonitors}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, showMonitors: !prev.showMonitors }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <ImageIcon size={14} color="#38bdf8" /> {tr.settingShowMonitors}
                    </span>
                    <span className={`toggle-pill ${settings.showMonitors ? 'on' : ''}`} />
                  </button>

                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <span
                      id="set-detail-level-label"
                      style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                    >
                      <Layers size={14} color="#38bdf8" /> {tr.settingDetailLevel}
                    </span>
                    <div
                      className="segmented-group"
                      role="group"
                      aria-labelledby="set-detail-level-label"
                    >
                      {(
                        [
                          ['low', tr.levelLow],
                          ['medium', tr.levelMedium],
                          ['high', tr.levelHigh],
                        ] as [DetailLevelSetting, string][]
                      ).map(([levelKey, levelLabel]) => (
                        <button
                          key={levelKey}
                          type="button"
                          className={`seg-btn ${settings.detailLevel === levelKey ? 'active' : ''}`}
                          aria-pressed={settings.detailLevel === levelKey}
                          style={{ padding: '3px 8px', fontSize: '10.5px' }}
                          onClick={() =>
                            setSettings((prev) => ({ ...prev, detailLevel: levelKey }))
                          }
                        >
                          {levelLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <span
                      id="set-bubble-density-label"
                      style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                    >
                      <MessageSquare size={14} color="#818cf8" /> {tr.settingBubbleDensity}
                    </span>
                    <div
                      className="segmented-group"
                      role="group"
                      aria-labelledby="set-bubble-density-label"
                    >
                      {(
                        [
                          ['low', tr.levelLow],
                          ['medium', tr.levelMedium],
                          ['high', tr.levelHigh],
                        ] as [BubbleDensitySetting, string][]
                      ).map(([densityKey, densityLabel]) => (
                        <button
                          key={densityKey}
                          type="button"
                          className={`seg-btn ${settings.bubbleDensity === densityKey ? 'active' : ''}`}
                          aria-pressed={settings.bubbleDensity === densityKey}
                          style={{ padding: '3px 8px', fontSize: '10.5px' }}
                          onClick={() =>
                            setSettings((prev) => ({ ...prev, bubbleDensity: densityKey }))
                          }
                        >
                          {densityLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.showAllBubbles}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, showAllBubbles: !prev.showAllBubbles }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <MessageSquare size={14} color="#818cf8" /> {tr.settingBubbles}
                    </span>
                    <span className={`toggle-pill ${settings.showAllBubbles ? 'on' : ''}`} />
                  </button>

                </>
              )}

              {generalGroup === 'hud' && (
                <>
                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.showHudPanels}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, showHudPanels: !prev.showHudPanels }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Sliders size={14} color="#38bdf8" /> {tr.settingShowHudPanels}
                    </span>
                    <span className={`toggle-pill ${settings.showHudPanels ? 'on' : ''}`} />
                  </button>

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.showMinimap}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, showMinimap: !prev.showMinimap }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Compass size={14} color="#38bdf8" /> {tr.settingMinimap}
                    </span>
                    <span className={`toggle-pill ${settings.showMinimap ? 'on' : ''}`} />
                  </button>

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.showPerfOverlay}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, showPerfOverlay: !prev.showPerfOverlay }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Gauge size={14} color="#38bdf8" /> {tr.settingPerfOverlay}
                    </span>
                    <span className={`toggle-pill ${settings.showPerfOverlay ? 'on' : ''}`} />
                  </button>

                  <SliderSetting
                    id="set-hud-font-scale"
                    label={tr.settingHudFontScale}
                    value={settings.hudFontScale}
                    min={0.85}
                    max={1.25}
                    step={0.05}
                    display={`${Math.round(settings.hudFontScale * 100)}%`}
                    onChange={(value) =>
                      setSettings((prev) => ({
                        ...prev,
                        hudFontScale: Math.round(value * 100) / 100,
                      }))
                    }
                  />

                  <SliderSetting
                    id="set-glass-opacity"
                    label={tr.settingGlassOpacity}
                    value={settings.glassOpacity}
                    min={30}
                    max={100}
                    step={5}
                    display={`${settings.glassOpacity}%`}
                    onChange={(value) => setSettings((prev) => ({ ...prev, glassOpacity: value }))}
                  />
                </>
              )}

              {generalGroup === 'effects' && (
                <>
                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.showPets}
                    onClick={() => setSettings((prev) => ({ ...prev, showPets: !prev.showPets }))}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <PawPrint size={14} color="#f59e0b" /> {tr.settingPets}
                    </span>
                    <span className={`toggle-pill ${settings.showPets ? 'on' : ''}`} />
                  </button>

                  <div className="setting-row" style={{ cursor: 'default' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Zap size={14} color="#f59e0b" /> {tr.settingBeamStyle}
                    </span>
                    <div className="segmented-group" role="group" aria-label={tr.settingBeamStyle}>
                      {(
                        [
                          ['laser', tr.beamLaser],
                          ['neon', tr.beamNeon],
                          ['off', tr.beamOff],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={`seg-btn ${settings.beamStyle === value ? 'active' : ''}`}
                          aria-pressed={settings.beamStyle === value}
                          style={{ padding: '3px 8px', fontSize: '10.5px' }}
                          onClick={() => setSettings((prev) => ({ ...prev, beamStyle: value }))}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>


                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.celebrationEnabled}
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        celebrationEnabled: !prev.celebrationEnabled,
                      }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <PartyPopper size={14} color="#f472b6" /> {tr.settingCelebration}
                    </span>
                    <span
                      className={`toggle-pill ${settings.celebrationEnabled ? 'on' : ''}`}
                    />
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {settingsTab === 'audio' && (
          <>
            <div className="audio-card">
              <button
                type="button"
                className="audio-card-head"
                aria-pressed={settings.soundEnabled}
                onClick={() =>
                  setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
                }
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                  {settings.soundEnabled ? (
                    <Volume2 size={14} color="#10b981" />
                  ) : (
                    <VolumeX size={14} color="#94a3b8" />
                  )}
                  {tr.settingSoundMaster}
                </span>
                <span className={`toggle-pill ${settings.soundEnabled ? 'on' : ''}`} />
              </button>
              <div className="volume-row">
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {tr.settingMasterVolume}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.masterVolume}
                  disabled={!settings.soundEnabled}
                  className="volume-slider"
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, masterVolume: Number(e.target.value) }))
                  }
                />
                <span className="volume-val mono">{settings.masterVolume}%</span>
              </div>
            </div>

            {(
              [
                {
                  enabledKey: 'typingSoundEnabled',
                  volKey: 'typingVolume',
                  label: tr.settingTypingSound,
                  icon: <Keyboard size={14} color="#38bdf8" />,
                },
                {
                  enabledKey: 'dataFlowSoundEnabled',
                  volKey: 'dataFlowVolume',
                  label: tr.settingDataFlowSound,
                  icon: <Radio size={14} color="#818cf8" />,
                },
                {
                  enabledKey: 'alertSoundEnabled',
                  volKey: 'alertVolume',
                  label: tr.settingAlertSound,
                  icon: <Bell size={14} color="#f59e0b" />,
                },
                {
                  enabledKey: 'voiceEnabled',
                  volKey: 'voiceVolume',
                  label: tr.settingVoiceSound,
                  icon: <Mic size={14} color="#10b981" />,
                },
                {
                  enabledKey: 'ambientSoundEnabled',
                  volKey: 'ambientVolume',
                  label: tr.settingAmbientSound,
                  icon: <Activity size={14} color="#22d3ee" />,
                },
              ] as const
            ).map((ch) => {
              const isOn = settings[ch.enabledKey];
              const vol = settings[ch.volKey];
              return (
                <div className="audio-card" key={ch.enabledKey}>
                  <button
                    type="button"
                    className="audio-card-head"
                    aria-pressed={isOn}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, [ch.enabledKey]: !prev[ch.enabledKey] }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {ch.icon} {ch.label}
                    </span>
                    <span className={`toggle-pill ${isOn ? 'on' : ''}`} />
                  </button>
                  <div className="volume-row">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={vol}
                      disabled={!settings.soundEnabled || !isOn}
                      className="volume-slider"
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, [ch.volKey]: Number(e.target.value) }))
                      }
                    />
                    <span className="volume-val mono">{vol}%</span>
                  </div>
                </div>
              );
            })}

            <div className="audio-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span style={{ fontSize: '11.5px', color: 'var(--text-main)' }}>
                  {tr.settingVoiceMode}
                </span>
                <div className="segmented-group">
                  <button
                    type="button"
                    className={`seg-btn ${settings.voiceFilter === 'all' ? 'active' : ''}`}
                    style={{ padding: '2px 8px', fontSize: '10.5px' }}
                    onClick={() => setSettings((prev) => ({ ...prev, voiceFilter: 'all' }))}
                  >
                    {tr.voiceModeAll}
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${settings.voiceFilter === 'important' ? 'active' : ''}`}
                    style={{ padding: '2px 8px', fontSize: '10.5px' }}
                    onClick={() => setSettings((prev) => ({ ...prev, voiceFilter: 'important' }))}
                  >
                    {tr.voiceModeImportant}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span style={{ fontSize: '11.5px', color: 'var(--text-main)', flexShrink: 0 }}>
                  {settings.language === 'vi' ? tr.settingVoiceActorVi : tr.settingVoiceActorEn}
                </span>
                <select
                  className="search-box"
                  style={{ flex: 1, minWidth: 0, padding: '3px 7px', fontSize: '11px' }}
                  value={settings.voiceURI}
                  disabled={!settings.soundEnabled || !settings.voiceEnabled}
                  onChange={(e) => setSettings((prev) => ({ ...prev, voiceURI: e.target.value }))}
                >
                  <option value="">{tr.voiceActorAuto}</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>

              {settings.language === 'vi' && voices.length === 0 && (
                <p
                  role="note"
                  style={{ margin: 0, fontSize: '10.5px', lineHeight: 1.45, color: '#fbbf24' }}
                >
                  {tr.voiceMissingWarning}
                </p>
              )}

              <div className="volume-row">
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>
                  {tr.settingVoiceRate}
                </span>
                <input
                  type="range"
                  min={75}
                  max={145}
                  value={Math.round(settings.voiceRate * 100)}
                  disabled={!settings.soundEnabled || !settings.voiceEnabled}
                  className="volume-slider"
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, voiceRate: Number(e.target.value) / 100 }))
                  }
                />
                <span className="volume-val mono">{settings.voiceRate.toFixed(2)}x</span>
              </div>
            </div>

            <div className="audio-card">
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {tr.testSoundsLabel}
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '5px' }}>
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'center', padding: '5px 6px', fontSize: '11px' }}
                  onClick={() => {
                    unlockAudioContext();
                    playTypingBurst(Math.max(0.4, typingVol || settings.masterVolume / 100), 3);
                  }}
                >
                  {tr.btnTestKey}
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'center', padding: '5px 6px', fontSize: '11px' }}
                  onClick={() => {
                    unlockAudioContext();
                    playDataTransmission(Math.max(0.4, dataFlowVol || settings.masterVolume / 100));
                  }}
                >
                  {tr.btnTestStream}
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'center', padding: '5px 6px', fontSize: '11px' }}
                  onClick={() => {
                    unlockAudioContext();
                    playNotificationChime('success', Math.max(0.5, alertVol));
                    speakAgentAnnouncement(
                      buildVoiceLine(settings.language, 'sample'),
                      Math.max(0.6, voiceVol || settings.masterVolume / 100),
                      Math.floor(Math.random() * 10),
                      {
                        urgent: true,
                        voiceURI: settings.voiceURI,
                        voiceRate: settings.voiceRate,
                        language: settings.language,
                      }
                    );
                  }}
                >
                  {tr.btnTestVoice}
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'center', padding: '5px 6px', fontSize: '11px' }}
                  onClick={() => {
                    unlockAudioContext();
                    playNotificationChime('error', Math.max(0.5, alertVol || settings.masterVolume / 100));
                  }}
                >
                  {tr.btnTestError}
                </button>
              </div>
            </div>
          </>
        )}

        {settingsTab === 'system' && (
          <>
                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.desktopNotifications}
                    onClick={async () => {
                      const next = !settings.desktopNotifications;
                      if (next) {
                        const ok = await ensureNotificationPermission();
                        if (!ok) {
                          onToast('OS notification permission denied');
                          return;
                        }
                      }
                      setSettings((prev) => ({ ...prev, desktopNotifications: next }));
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <BellRing size={14} color="#f59e0b" /> {tr.settingNotifications}
                    </span>
                    <span className={`toggle-pill ${settings.desktopNotifications ? 'on' : ''}`} />
                  </button>

                  <button
                    type="button"
                    className="setting-row"
                    aria-pressed={settings.fullscreen}
                    onClick={onToggleFullscreen}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {settings.fullscreen ? (
                        <Minimize2 size={14} color="#38bdf8" />
                      ) : (
                        <Maximize2 size={14} color="#38bdf8" />
                      )}{' '}
                      {tr.settingFullscreen}
                    </span>
                    <span className={`toggle-pill ${settings.fullscreen ? 'on' : ''}`} />
                  </button>

            {!desktopRuntime && (
              <div
                className="setting-row"
                style={{
                  cursor: 'default',
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: '6px',
                }}
              >
                <label htmlFor="bridge-url" style={{ fontSize: '12px' }}>
                  Telemetry bridge (Tailscale)
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    id="bridge-url"
                    className="search-box mono"
                    style={{ flex: 1, minWidth: 0 }}
                    value={bridgeInput}
                    placeholder="https://your-bridge.tailnet-name.ts.net"
                    onChange={(e) => onChangeBridgeInput(e.target.value)}
                    onBlur={() => onChangeBridgeInput(resolveBridgeBase())}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '6px 10px' }}
                    onClick={() => {
                      persistBridgeBase(bridgeInput);
                      persistBridgeToken(bridgeTokenInput);
                      onApplyBridge();
                      onClose();
                    }}
                  >
                    Connect
                  </button>
                </div>
                <input
                  type="password"
                  className="search-box mono"
                  value={bridgeTokenInput}
                  aria-label={tr.bridgeTokenLabel}
                  placeholder="Bridge Access Token / PIN (optional)"
                  onChange={(e) => onChangeBridgeTokenInput(e.target.value)}
                />
                <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                  Mode {dataMode.toUpperCase()} · {describeBridgeBase(bridgeBase)}
                </span>
              </div>
            )}

            {desktopRuntime && (
              <>
                <div
                  className="setting-row"
                  style={{ cursor: 'default', flexDirection: 'column', alignItems: 'flex-start', gap: '3px' }}
                >
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Hermes Home</span>
                  <span className="mono" style={{ fontSize: '11px', wordBreak: 'break-all' }}>
                    {hermesHome}
                  </span>
                </div>

                <div
                  className="setting-row"
                  style={{
                    cursor: 'default',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    gap: '6px',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px' }}>
                    <Shield size={13} color="#38bdf8" /> Remote Bridge Access Token (Optional)
                  </span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="password"
                      className="search-box mono"
                      style={{ flex: 1, minWidth: 0 }}
                      value={desktopBridgeToken}
                      aria-label={tr.bridgeTokenLabel}
                      placeholder="Leave empty for open Tailscale access"
                      onChange={(e) => onChangeDesktopBridgeToken(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '6px 10px' }}
                      onClick={() => {
                        invoke('set_bridge_token', { token: desktopBridgeToken })
                          .then(() => onToast('Updated remote bridge token'))
                          .catch((err) => onToast(String(err)));
                      }}
                    >
                      Save
                    </button>
                  </div>
                </div>
              </>
            )}

            {updaterAvailable && (
              <div
                className="setting-row"
                style={{ cursor: 'default', flexDirection: 'column', alignItems: 'stretch', gap: '6px' }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px' }}>
                  <Download size={13} color="#22c55e" /> {tr.settingUpdatesTitle}
                </span>
                <span className="mono" style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                  {appVersion ? tr.settingAppVersion(appVersion) : '…'}
                </span>

                {updatePercent !== null && (
                  <div
                    style={{ height: 4, borderRadius: 2, background: 'rgba(148, 163, 184, 0.25)', overflow: 'hidden' }}
                    role="progressbar"
                    aria-valuenow={updatePercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${updatePercent}%`,
                        background: '#22c55e',
                        transition: 'width 150ms linear',
                      }}
                    />
                  </div>
                )}

                {updateCheck?.status === 'current' && (
                  <span style={{ fontSize: '10.5px', color: '#22c55e' }}>{tr.settingUpToDate}</span>
                )}
                {updateCheck?.status === 'available' && (
                  <span style={{ fontSize: '10.5px', color: '#38bdf8' }}>
                    {tr.settingUpdateAvailable(updateCheck.version)}
                  </span>
                )}
                {updateCheck?.status === 'error' && (
                  <span style={{ fontSize: '10.5px', color: '#f87171' }}>
                    {tr.settingUpdateError(updateCheck.message)}
                  </span>
                )}

                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ flex: 1, justifyContent: 'center', padding: '6px' }}
                    onClick={handleCheckUpdates}
                    disabled={updateBusy}
                  >
                    <RefreshCw size={13} />
                    {updateBusy && updatePercent === null ? tr.settingCheckingUpdates : tr.settingCheckUpdates}
                  </button>

                  {updateCheck?.status === 'available' && (
                    <button
                      type="button"
                      className="btn active"
                      style={{ flex: 1, justifyContent: 'center', padding: '6px' }}
                      onClick={handleInstallUpdate}
                      disabled={updateBusy}
                    >
                      <Download size={13} />
                      {updatePercent !== null ? tr.settingUpdateProgress(updatePercent) : tr.settingDownloadInstall}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1, justifyContent: 'center', padding: '8px' }}
                onClick={() => {
                  onCaptureScreenshot();
                  onClose();
                }}
              >
                <ImageIcon size={13} color="#38bdf8" /> {tr.settingScreenshot}
              </button>

              <button
                type="button"
                className="btn active"
                style={{ flex: 1, justifyContent: 'center', padding: '8px' }}
                onClick={() => {
                  onRefresh();
                  onClose();
                }}
              >
                <RefreshCw size={13} /> {tr.settingRefreshNow}
              </button>
            </div>

            <button
              type="button"
              className="setting-row"
              style={{ justifyContent: 'center', color: '#f59e0b', marginTop: '2px' }}
              onClick={() => {
                setSettings({
                  ...DEFAULT_LAB_SETTINGS,
                  language: settings.language,
                  theme: settings.theme,
                });
                playInteractionSfx('click', 0.5);
              }}
            >
              <RotateCcw size={13} /> {tr.settingResetDefaults}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
