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
    };
    saveLabSettings(custom);
    expect(loadLabSettings()).toEqual(custom);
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
});
