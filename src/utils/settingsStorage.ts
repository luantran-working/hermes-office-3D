import { CameraPreset, ThemeMode } from '../types/hermes';
import { Language } from './i18n';

export type GraphicsQualitySetting = 'auto' | 'high' | 'balanced' | 'lite';
export type VoiceFilterSetting = 'all' | 'important';
export type ThemeScheduleSetting = 'manual' | 'auto_clock';
export type WeatherEffectSetting = 'clear' | 'rain';
export type BeamStyleSetting = 'laser' | 'neon' | 'off';
/** When the camera should jump to an employee on its own. */
export type AutoFocusAgentSetting = 'off' | 'errors' | 'tasks';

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
  hideIdle: boolean;
  fullscreen: boolean;
  celebrationEnabled: boolean;
  maxDesks: 8 | 12 | 20;
  cameraPreset: Exclude<CameraPreset, 'focus'>;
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
  hideIdle: false,
  fullscreen: false,
  celebrationEnabled: true,
  maxDesks: 12,
  cameraPreset: 'overview',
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
