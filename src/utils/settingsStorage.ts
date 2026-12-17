import { CameraPreset, ThemeMode } from '../types/hermes';
import { Language } from './i18n';

export type GraphicsQualitySetting = 'auto' | 'high' | 'balanced' | 'lite';
export type VoiceFilterSetting = 'all' | 'important';
export type ThemeScheduleSetting = 'manual' | 'auto_clock';
export type WeatherEffectSetting = 'clear' | 'rain';
export type BeamStyleSetting = 'laser' | 'neon' | 'off';
/** When the camera should jump to an employee on its own. */
export type AutoFocusAgentSetting = 'off' | 'errors' | 'tasks';
/** How much geometry/detail the 3D scene may spend per desk. */
export type DetailLevelSetting = 'low' | 'medium' | 'high';
/** How chatty the automatic 3D speech bubbles are. */
export type BubbleDensitySetting = 'low' | 'medium' | 'high';
/** Free-orbit 3D camera, or a fixed top-down orthographic 2D view (portrait-friendly). */
export type CameraModeSetting = '3d' | '2d';

export interface LabSettings {
  language: Language;
  theme: ThemeMode;
  themeSchedule: ThemeScheduleSetting;
  weatherEffect: WeatherEffectSetting;
  showAllBubbles: boolean;
  showHudPanels: boolean;
  showDrone: boolean;
  showPets: boolean;
  showDecor: boolean;
  beamStyle: BeamStyleSetting;
  showMinimap: boolean;
  followCam: boolean;
  showPerfOverlay: boolean;
  autoFocusAgent: AutoFocusAgentSetting;
  graphicsQuality: GraphicsQualitySetting;
  desktopNotifications: boolean;
  soundEnabled: boolean;
  masterVolume: number;
  typingSoundEnabled: boolean;
  typingVolume: number;
  dataFlowSoundEnabled: boolean;
  dataFlowVolume: number;
  alertSoundEnabled: boolean;
  alertVolume: number;
  voiceEnabled: boolean;
  voiceVolume: number;
  voiceFilter: VoiceFilterSetting;
  voiceURI: string;
  voiceRate: number;
  ambientSoundEnabled: boolean;
  ambientVolume: number;
  autoRotate: boolean;
  /** OrbitControls autoRotateSpeed (0.1 slow … 3 fast). */
  cameraRotateSpeed: number;
  /** Camera fly-to gain when a preset/agent is focused (1 glide … 12 snap). */
  cameraFocusSpeed: number;
  /** OrbitControls zoomSpeed multiplier (0.2 fine … 2 twitchy). */
  zoomSensitivity: number;
  /** Maximum downward tilt in degrees (30 … 89). */
  pitchLimit: number;
  /** Spacing between two automatic camera jumps, ms. */
  autoFocusDelayMs: number;
  /** Master switch for automatic camera jumps. */
  autoFocusEnabled: boolean;
  /** Chatter level of the automatic 3D speech bubbles. */
  bubbleDensity: BubbleDensitySetting;
  /** Shadow-map / dpr budget for the 3D scene. */
  detailLevel: DetailLevelSetting;
  /** Draw the dual-monitor setup on every desk. */
  showMonitors: boolean;
  hudFontScale: number;
  glassOpacity: number;
  hideIdle: boolean;
  fullscreen: boolean;
  celebrationEnabled: boolean;
  maxDesks: 8 | 12 | 20;
  cameraPreset: Exclude<CameraPreset, 'focus'>;
  /** '3d' = free orbit perspective camera, '2d' = fixed top-down orthographic view. */
  cameraMode: CameraModeSetting;
}

const STORAGE_KEY = 'hermes-office-3d:settings:v1';
/** Pre-rename key — read once and migrated forward so settings survive the rename. */
const LEGACY_STORAGE_KEY = 'hermes-labs:settings:v1';

export const DEFAULT_LAB_SETTINGS: LabSettings = {
  language: 'en',
  theme: 'dark',
  themeSchedule: 'manual',
  weatherEffect: 'clear',
  showAllBubbles: false,
  showHudPanels: true,
  showDrone: true,
  showPets: true,
  showDecor: true,
  beamStyle: 'laser',
  showMinimap: true,
  showPerfOverlay: false,
  followCam: true,
  autoFocusAgent: 'tasks',
  graphicsQuality: 'auto',
  desktopNotifications: false,
  soundEnabled: true,
  masterVolume: 70,
  typingSoundEnabled: true,
  typingVolume: 55,
  dataFlowSoundEnabled: true,
  dataFlowVolume: 45,
  alertSoundEnabled: true,
  alertVolume: 75,
  voiceEnabled: true,
  voiceVolume: 85,
  voiceFilter: 'all',
  voiceURI: '',
  voiceRate: 1.0,
  ambientSoundEnabled: false,
  ambientVolume: 30,
  autoRotate: false,
  cameraRotateSpeed: 0.65,
  cameraFocusSpeed: 4.5,
  zoomSensitivity: 1,
  pitchLimit: 80,
  autoFocusDelayMs: 3000,
  autoFocusEnabled: true,
  bubbleDensity: 'medium',
  detailLevel: 'high',
  showMonitors: true,
  hudFontScale: 1,
  glassOpacity: 100,
  hideIdle: false,
  fullscreen: false,
  celebrationEnabled: true,
  maxDesks: 12,
  cameraPreset: 'overview',
  cameraMode: '3d',
};

function clampNum(value: unknown, min: number, max: number, fallback: number, round = true): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  return round ? Math.round(clamped) : Math.round(clamped * 100) / 100;
}

export function loadLabSettings(): LabSettings {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return DEFAULT_LAB_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<LabSettings>;
    // Settings saved before the 3D tab was split used interim key names; read
    // them forward so an existing install keeps its camera tuning.
    const legacy = parsed as Partial<LabSettings> & {
      cameraZoomSpeed?: unknown;
      cameraPitchLimit?: unknown;
    };
    migrateLegacyStorage(raw);
    return {
      language: parsed.language === 'vi' ? 'vi' : 'en',
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      themeSchedule: parsed.themeSchedule === 'auto_clock' ? 'auto_clock' : 'manual',
      weatherEffect: parsed.weatherEffect === 'rain' ? 'rain' : 'clear',
      beamStyle:
        parsed.beamStyle === 'neon' || parsed.beamStyle === 'off' ? parsed.beamStyle : 'laser',
      showAllBubbles:
        typeof parsed.showAllBubbles === 'boolean'
          ? parsed.showAllBubbles
          : DEFAULT_LAB_SETTINGS.showAllBubbles,
      showHudPanels:
        typeof parsed.showHudPanels === 'boolean'
          ? parsed.showHudPanels
          : DEFAULT_LAB_SETTINGS.showHudPanels,
      showDrone:
        typeof parsed.showDrone === 'boolean'
          ? parsed.showDrone
          : DEFAULT_LAB_SETTINGS.showDrone,
      showPets:
        typeof parsed.showPets === 'boolean'
          ? parsed.showPets
          : DEFAULT_LAB_SETTINGS.showPets,
      showDecor:
        typeof parsed.showDecor === 'boolean'
          ? parsed.showDecor
          : DEFAULT_LAB_SETTINGS.showDecor,
      showMinimap:
        typeof parsed.showMinimap === 'boolean'
          ? parsed.showMinimap
          : DEFAULT_LAB_SETTINGS.showMinimap,
      showPerfOverlay:
        typeof parsed.showPerfOverlay === 'boolean'
          ? parsed.showPerfOverlay
          : DEFAULT_LAB_SETTINGS.showPerfOverlay,
      followCam:
        typeof parsed.followCam === 'boolean'
          ? parsed.followCam
          : DEFAULT_LAB_SETTINGS.followCam,
      autoFocusAgent:
        parsed.autoFocusAgent === 'off' ||
        parsed.autoFocusAgent === 'errors' ||
        parsed.autoFocusAgent === 'tasks'
          ? parsed.autoFocusAgent
          : DEFAULT_LAB_SETTINGS.autoFocusAgent,
      graphicsQuality:
        parsed.graphicsQuality === 'high' ||
        parsed.graphicsQuality === 'balanced' ||
        parsed.graphicsQuality === 'lite'
          ? parsed.graphicsQuality
          : 'auto',
      desktopNotifications:
        typeof parsed.desktopNotifications === 'boolean'
          ? parsed.desktopNotifications
          : DEFAULT_LAB_SETTINGS.desktopNotifications,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_LAB_SETTINGS.soundEnabled,
      masterVolume: clampNum(parsed.masterVolume, 0, 100, DEFAULT_LAB_SETTINGS.masterVolume),
      typingSoundEnabled:
        typeof parsed.typingSoundEnabled === 'boolean'
          ? parsed.typingSoundEnabled
          : DEFAULT_LAB_SETTINGS.typingSoundEnabled,
      typingVolume: clampNum(parsed.typingVolume, 0, 100, DEFAULT_LAB_SETTINGS.typingVolume),
      dataFlowSoundEnabled:
        typeof parsed.dataFlowSoundEnabled === 'boolean'
          ? parsed.dataFlowSoundEnabled
          : DEFAULT_LAB_SETTINGS.dataFlowSoundEnabled,
      dataFlowVolume: clampNum(parsed.dataFlowVolume, 0, 100, DEFAULT_LAB_SETTINGS.dataFlowVolume),
      alertSoundEnabled:
        typeof parsed.alertSoundEnabled === 'boolean'
          ? parsed.alertSoundEnabled
          : DEFAULT_LAB_SETTINGS.alertSoundEnabled,
      alertVolume: clampNum(parsed.alertVolume, 0, 100, DEFAULT_LAB_SETTINGS.alertVolume),
      voiceEnabled:
        typeof parsed.voiceEnabled === 'boolean'
          ? parsed.voiceEnabled
          : DEFAULT_LAB_SETTINGS.voiceEnabled,
      voiceVolume: clampNum(parsed.voiceVolume, 0, 100, DEFAULT_LAB_SETTINGS.voiceVolume),
      voiceFilter: parsed.voiceFilter === 'important' ? 'important' : 'all',
      voiceURI: typeof parsed.voiceURI === 'string' ? parsed.voiceURI : '',
      voiceRate: clampNum(parsed.voiceRate, 0.75, 1.45, DEFAULT_LAB_SETTINGS.voiceRate, false),
      ambientSoundEnabled:
        typeof parsed.ambientSoundEnabled === 'boolean'
          ? parsed.ambientSoundEnabled
          : DEFAULT_LAB_SETTINGS.ambientSoundEnabled,
      ambientVolume: clampNum(parsed.ambientVolume, 0, 100, DEFAULT_LAB_SETTINGS.ambientVolume),
      autoRotate:
        typeof parsed.autoRotate === 'boolean'
          ? parsed.autoRotate
          : DEFAULT_LAB_SETTINGS.autoRotate,
      cameraRotateSpeed: clampNum(
        parsed.cameraRotateSpeed,
        0.1,
        3,
        DEFAULT_LAB_SETTINGS.cameraRotateSpeed,
        false
      ),
      cameraFocusSpeed: clampNum(
        parsed.cameraFocusSpeed,
        1,
        12,
        DEFAULT_LAB_SETTINGS.cameraFocusSpeed,
        false
      ),
      zoomSensitivity: clampNum(
        // `cameraZoomSpeed` was the interim key before the 3D tab was split (t_067b7f59).
        parsed.zoomSensitivity ?? legacy.cameraZoomSpeed,
        0.2,
        2,
        DEFAULT_LAB_SETTINGS.zoomSensitivity,
        false
      ),
      pitchLimit: clampNum(
        parsed.pitchLimit ?? legacy.cameraPitchLimit,
        30,
        89,
        DEFAULT_LAB_SETTINGS.pitchLimit
      ),
      autoFocusDelayMs: clampNum(
        parsed.autoFocusDelayMs,
        1000,
        15000,
        DEFAULT_LAB_SETTINGS.autoFocusDelayMs
      ),
      autoFocusEnabled:
        typeof parsed.autoFocusEnabled === 'boolean'
          ? parsed.autoFocusEnabled
          : DEFAULT_LAB_SETTINGS.autoFocusEnabled,
      bubbleDensity:
        parsed.bubbleDensity === 'low' || parsed.bubbleDensity === 'high'
          ? parsed.bubbleDensity
          : 'medium',
      detailLevel:
        parsed.detailLevel === 'low' || parsed.detailLevel === 'medium'
          ? parsed.detailLevel
          : 'high',
      showMonitors:
        typeof parsed.showMonitors === 'boolean'
          ? parsed.showMonitors
          : DEFAULT_LAB_SETTINGS.showMonitors,
      hudFontScale: clampNum(
        parsed.hudFontScale,
        0.85,
        1.25,
        DEFAULT_LAB_SETTINGS.hudFontScale,
        false
      ),
      glassOpacity: clampNum(
        parsed.glassOpacity,
        30,
        100,
        DEFAULT_LAB_SETTINGS.glassOpacity
      ),
      hideIdle:
        typeof parsed.hideIdle === 'boolean'
          ? parsed.hideIdle
          : DEFAULT_LAB_SETTINGS.hideIdle,
      fullscreen:
        typeof parsed.fullscreen === 'boolean'
          ? parsed.fullscreen
          : DEFAULT_LAB_SETTINGS.fullscreen,
      celebrationEnabled:
        typeof parsed.celebrationEnabled === 'boolean'
          ? parsed.celebrationEnabled
          : DEFAULT_LAB_SETTINGS.celebrationEnabled,
      maxDesks:
        parsed.maxDesks === 8 || parsed.maxDesks === 20 ? parsed.maxDesks : 12,
      cameraPreset:
        parsed.cameraPreset === 'top' ||
        parsed.cameraPreset === 'core' ||
        parsed.cameraPreset === 'telemetry' ||
        parsed.cameraPreset === 'cron'
          ? parsed.cameraPreset
          : 'overview',
      cameraMode: parsed.cameraMode === '2d' ? '2d' : '3d',
    };
  } catch {
    return DEFAULT_LAB_SETTINGS;
  }
}

function migrateLegacyStorage(raw: string): void {
  try {
    if (window.localStorage.getItem(STORAGE_KEY) === null) {
      window.localStorage.setItem(STORAGE_KEY, raw);
    }
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function saveLabSettings(settings: LabSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
