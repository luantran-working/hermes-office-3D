import { CameraPreset, ThemeMode } from '../types/hermes';
import { Language } from './i18n';

export interface LabSettings {
  language: Language;
  theme: ThemeMode;
  showAllBubbles: boolean;
  showHudPanels: boolean;
  showDrone: boolean;
  showPets: boolean;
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
  ambientSoundEnabled: boolean;
  ambientVolume: number;
  autoRotate: boolean;
  hideIdle: boolean;
  fullscreen: boolean;
  maxDesks: 8 | 12 | 20;
  cameraPreset: Exclude<CameraPreset, 'focus'>;
}

const STORAGE_KEY = 'hermes-labs:settings:v1';

export const DEFAULT_LAB_SETTINGS: LabSettings = {
  language: 'en',
  theme: 'dark',
  showAllBubbles: false,
  showHudPanels: true,
  showDrone: true,
  showPets: true,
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
  ambientSoundEnabled: false,
  ambientVolume: 30,
  autoRotate: false,
  hideIdle: false,
  fullscreen: false,
  maxDesks: 12,
  cameraPreset: 'overview',
};

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function loadLabSettings(): LabSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LAB_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<LabSettings>;
    return {
      language: parsed.language === 'vi' ? 'vi' : 'en',
      theme: parsed.theme === 'light' ? 'light' : 'dark',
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
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_LAB_SETTINGS.soundEnabled,
      masterVolume: clampVolume(parsed.masterVolume, DEFAULT_LAB_SETTINGS.masterVolume),
      typingSoundEnabled:
        typeof parsed.typingSoundEnabled === 'boolean'
          ? parsed.typingSoundEnabled
          : DEFAULT_LAB_SETTINGS.typingSoundEnabled,
      typingVolume: clampVolume(parsed.typingVolume, DEFAULT_LAB_SETTINGS.typingVolume),
      dataFlowSoundEnabled:
        typeof parsed.dataFlowSoundEnabled === 'boolean'
          ? parsed.dataFlowSoundEnabled
          : DEFAULT_LAB_SETTINGS.dataFlowSoundEnabled,
      dataFlowVolume: clampVolume(parsed.dataFlowVolume, DEFAULT_LAB_SETTINGS.dataFlowVolume),
      alertSoundEnabled:
        typeof parsed.alertSoundEnabled === 'boolean'
          ? parsed.alertSoundEnabled
          : DEFAULT_LAB_SETTINGS.alertSoundEnabled,
      alertVolume: clampVolume(parsed.alertVolume, DEFAULT_LAB_SETTINGS.alertVolume),
      voiceEnabled:
        typeof parsed.voiceEnabled === 'boolean'
          ? parsed.voiceEnabled
          : DEFAULT_LAB_SETTINGS.voiceEnabled,
      voiceVolume: clampVolume(parsed.voiceVolume, DEFAULT_LAB_SETTINGS.voiceVolume),
      ambientSoundEnabled:
        typeof parsed.ambientSoundEnabled === 'boolean'
          ? parsed.ambientSoundEnabled
          : DEFAULT_LAB_SETTINGS.ambientSoundEnabled,
      ambientVolume: clampVolume(parsed.ambientVolume, DEFAULT_LAB_SETTINGS.ambientVolume),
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

export function saveLabSettings(settings: LabSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
