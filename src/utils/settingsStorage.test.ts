import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LAB_SETTINGS,
  loadLabSettings,
  saveLabSettings,
  type LabSettings,
} from './settingsStorage';

const NEW_KEY = 'hermes-office-3d:settings:v1';
const LEGACY_KEY = 'hermes-labs:settings:v1';

function installStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  vi.stubGlobal('window', { localStorage: storage });
  return store;
}

describe('settingsStorage', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns defaults when nothing is stored', () => {
    installStorage();
    expect(loadLabSettings()).toEqual(DEFAULT_LAB_SETTINGS);
  });

  it('round-trips a saved settings object', () => {
    installStorage();
    const custom: LabSettings = {
      ...DEFAULT_LAB_SETTINGS,
      language: 'vi',
      theme: 'light',
      soundEnabled: false,
      masterVolume: 42,
      voiceURI: 'Microsoft An - Vietnamese (Vietnam)',
      voiceRate: 1.25,
      maxDesks: 20,
      cameraPreset: 'core',
      cameraMode: '2d',
      cameraRotateSpeed: 1.5,
      zoomSensitivity: 0.6,
      pitchLimit: 65,
      autoFocusDelayMs: 4500,
      hudFontScale: 1.15,
      glassOpacity: 60,
    };
    saveLabSettings(custom);
    expect(loadLabSettings()).toEqual(custom);
  });

  it('keeps a valid camera mode and rejects unknown ones', () => {
    installStorage({ [NEW_KEY]: JSON.stringify({ cameraMode: '2d' }) });
    expect(loadLabSettings().cameraMode).toBe('2d');

    installStorage({ [NEW_KEY]: JSON.stringify({ cameraMode: 'isometric' }) });
    expect(loadLabSettings().cameraMode).toBe('3d');
    expect(DEFAULT_LAB_SETTINGS.cameraMode).toBe('3d');
  });

  it('clamps numeric values into their allowed range', () => {
    installStorage({
      [NEW_KEY]: JSON.stringify({ masterVolume: 250, voiceRate: 9, maxDesks: 99 }),
    });
    const loaded = loadLabSettings();
    expect(loaded.masterVolume).toBe(100);
    expect(loaded.voiceRate).toBe(1.45);
    expect(loaded.maxDesks).toBe(12);
  });

  it('migrates the pre-rename storage key once', () => {
    const store = installStorage({
      [LEGACY_KEY]: JSON.stringify({ language: 'vi', masterVolume: 33 }),
    });
    expect(loadLabSettings().language).toBe('vi');
    expect(store.has(NEW_KEY)).toBe(true);
    expect(store.has(LEGACY_KEY)).toBe(false);
    expect(JSON.parse(store.get(NEW_KEY) ?? '{}').masterVolume).toBe(33);
  });

  it('falls back to defaults on corrupted JSON', () => {
    installStorage({ [NEW_KEY]: '{not-json' });
    expect(loadLabSettings()).toEqual(DEFAULT_LAB_SETTINGS);
  });

  it('keeps a valid auto-focus mode and rejects unknown ones', () => {
    installStorage({ [NEW_KEY]: JSON.stringify({ autoFocusAgent: 'errors' }) });
    expect(loadLabSettings().autoFocusAgent).toBe('errors');

    installStorage({ [NEW_KEY]: JSON.stringify({ autoFocusAgent: 'sometimes' }) });
    expect(loadLabSettings().autoFocusAgent).toBe(DEFAULT_LAB_SETTINGS.autoFocusAgent);
    expect(DEFAULT_LAB_SETTINGS.autoFocusAgent).toBe('tasks');
  });

  it('fills the new camera/HUD keys with defaults for an old payload', () => {
    // Payload written before t_067b7f59: no camera/HUD tuning keys at all.
    installStorage({
      [NEW_KEY]: JSON.stringify({
        language: 'vi',
        theme: 'light',
        showMinimap: false,
        autoRotate: true,
        masterVolume: 44,
      }),
    });
    const loaded = loadLabSettings();
    expect(loaded.language).toBe('vi');
    expect(loaded.showMinimap).toBe(false);
    expect(loaded.cameraRotateSpeed).toBe(DEFAULT_LAB_SETTINGS.cameraRotateSpeed);
    expect(loaded.zoomSensitivity).toBe(DEFAULT_LAB_SETTINGS.zoomSensitivity);
    expect(loaded.pitchLimit).toBe(DEFAULT_LAB_SETTINGS.pitchLimit);
    expect(loaded.autoFocusDelayMs).toBe(DEFAULT_LAB_SETTINGS.autoFocusDelayMs);
    expect(loaded.hudFontScale).toBe(DEFAULT_LAB_SETTINGS.hudFontScale);
    expect(loaded.glassOpacity).toBe(DEFAULT_LAB_SETTINGS.glassOpacity);
  });

  it('clamps the camera/HUD tuning values into their ranges', () => {
    installStorage({
      [NEW_KEY]: JSON.stringify({
        cameraRotateSpeed: 99,
        zoomSensitivity: 0.01,
        pitchLimit: 5,
        autoFocusDelayMs: 999999,
        hudFontScale: 4,
        glassOpacity: 5,
      }),
    });
    const loaded = loadLabSettings();
    expect(loaded.cameraRotateSpeed).toBe(3);
    expect(loaded.zoomSensitivity).toBe(0.2);
    expect(loaded.pitchLimit).toBe(30);
    expect(loaded.autoFocusDelayMs).toBe(15000);
    expect(loaded.hudFontScale).toBe(1.25);
    expect(loaded.glassOpacity).toBe(30);
  });

  it('falls back per-field when the new keys are corrupted', () => {
    installStorage({
      [NEW_KEY]: JSON.stringify({
        cameraRotateSpeed: 'fast',
        zoomSensitivity: null,
        pitchLimit: {},
        autoFocusDelayMs: [],
        hudFontScale: '1.1',
        glassOpacity: false,
      }),
    });
    const loaded = loadLabSettings();
    expect(loaded.cameraRotateSpeed).toBe(DEFAULT_LAB_SETTINGS.cameraRotateSpeed);
    expect(loaded.zoomSensitivity).toBe(DEFAULT_LAB_SETTINGS.zoomSensitivity);
    expect(loaded.pitchLimit).toBe(DEFAULT_LAB_SETTINGS.pitchLimit);
    expect(loaded.autoFocusDelayMs).toBe(DEFAULT_LAB_SETTINGS.autoFocusDelayMs);
    expect(loaded.hudFontScale).toBe(DEFAULT_LAB_SETTINGS.hudFontScale);
    expect(loaded.glassOpacity).toBe(DEFAULT_LAB_SETTINGS.glassOpacity);
  });

  it('migrates the interim camera keys written before the 3D tab was split', () => {
    installStorage({
      [NEW_KEY]: JSON.stringify({
        cameraZoomSpeed: 0.35,
        cameraPitchLimit: 62,
        cameraRotateSpeed: 1.4,
      }),
    });
    const loaded = loadLabSettings();
    expect(loaded.zoomSensitivity).toBe(0.35);
    expect(loaded.pitchLimit).toBe(62);
    expect(loaded.cameraRotateSpeed).toBe(1.4);
  });

  it('round-trips the deep 3D settings and their enums', () => {
    installStorage();
    const custom: LabSettings = {
      ...DEFAULT_LAB_SETTINGS,
      cameraRotateSpeed: 2.25,
      cameraFocusSpeed: 9.5,
      zoomSensitivity: 1.75,
      pitchLimit: 74,
      autoFocusEnabled: false,
      autoFocusDelayMs: 6000,
      bubbleDensity: 'high',
      detailLevel: 'low',
      showMonitors: false,
      hudFontScale: 1.2,
      glassOpacity: 45,
    };
    saveLabSettings(custom);
    expect(loadLabSettings()).toEqual(custom);
  });

  it('falls back to defaults for invalid enum values', () => {
    installStorage({
      [NEW_KEY]: JSON.stringify({ bubbleDensity: 'loud', detailLevel: 'ultra' }),
    });
    const loaded = loadLabSettings();
    expect(loaded.bubbleDensity).toBe(DEFAULT_LAB_SETTINGS.bubbleDensity);
    expect(loaded.detailLevel).toBe(DEFAULT_LAB_SETTINGS.detailLevel);
    expect(loaded.autoFocusEnabled).toBe(true);
    expect(loaded.showMonitors).toBe(true);
  });
});
