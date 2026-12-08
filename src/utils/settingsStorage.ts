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
  autoRotate: boolean;
  hideIdle: boolean;
  fullscreen: boolean;
  maxDesks: 8 | 12 | 20;
  cameraPreset: Exclude<CameraPreset, 'focus'>;
}

const STORAGE_KEY = 'hermes-labs:settings:v1';

const DEFAULT_SETTINGS: LabSettings = {
  language: 'en',
  theme: 'dark',
  showAllBubbles: false,
  showHudPanels: true,
  showDrone: true,
  showPets: true,
  soundEnabled: true,
  autoRotate: false,
  hideIdle: false,
  fullscreen: false,
  maxDesks: 12,
  cameraPreset: 'overview',
};

export function loadLabSettings(): LabSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<LabSettings>;
    return {
      language: parsed.language === 'vi' ? 'vi' : 'en',
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      showAllBubbles:
        typeof parsed.showAllBubbles === 'boolean'
          ? parsed.showAllBubbles
          : DEFAULT_SETTINGS.showAllBubbles,
      showHudPanels:
        typeof parsed.showHudPanels === 'boolean'
          ? parsed.showHudPanels
          : DEFAULT_SETTINGS.showHudPanels,
      showDrone:
        typeof parsed.showDrone === 'boolean'
          ? parsed.showDrone
          : DEFAULT_SETTINGS.showDrone,
      showPets:
        typeof parsed.showPets === 'boolean'
          ? parsed.showPets
          : DEFAULT_SETTINGS.showPets,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_SETTINGS.soundEnabled,
      autoRotate:
        typeof parsed.autoRotate === 'boolean'
          ? parsed.autoRotate
          : DEFAULT_SETTINGS.autoRotate,
      hideIdle:
        typeof parsed.hideIdle === 'boolean'
          ? parsed.hideIdle
          : DEFAULT_SETTINGS.hideIdle,
      fullscreen:
        typeof parsed.fullscreen === 'boolean'
          ? parsed.fullscreen
          : DEFAULT_SETTINGS.fullscreen,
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
    return DEFAULT_SETTINGS;
  }
}

export function saveLabSettings(settings: LabSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
