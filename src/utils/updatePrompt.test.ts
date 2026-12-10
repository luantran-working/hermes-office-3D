import { describe, expect, it } from 'vitest';
import {
  readDismissedUpdateVersion,
  shouldPromptUpdate,
  UPDATE_DISMISS_KEY,
  writeDismissedUpdateVersion,
  type KeyValueStorage,
} from './updatePrompt';
import type { UpdateCheckResult } from './updater';

function memoryStorage(seed: Record<string, string> = {}): KeyValueStorage & { dump: () => Record<string, string> } {
  const data = { ...seed };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
    dump: () => ({ ...data }),
  };
}

const available = {
  status: 'available',
  version: '0.1.6',
  currentVersion: '0.1.5',
  notes: 'fixes',
} as UpdateCheckResult;

describe('shouldPromptUpdate', () => {
  it('prompts for a fresh version', () => {
    expect(shouldPromptUpdate(available, null)).toBe(true);
  });

  it('stays quiet for a version the user dismissed', () => {
    expect(shouldPromptUpdate(available, '0.1.6')).toBe(false);
  });

  it('prompts again once a newer version appears', () => {
    expect(shouldPromptUpdate({ ...available, version: '0.1.7' } as UpdateCheckResult, '0.1.6')).toBe(
      true
    );
  });

  it('never prompts when the app is current, unavailable or errored', () => {
    expect(shouldPromptUpdate({ status: 'current', version: '0.1.5' }, null)).toBe(false);
    expect(shouldPromptUpdate({ status: 'unavailable' }, null)).toBe(false);
    expect(shouldPromptUpdate({ status: 'error', message: 'offline' }, null)).toBe(false);
  });
});

describe('dismissed version storage', () => {
  it('round-trips a version and clears it again', () => {
    const store = memoryStorage();
    expect(readDismissedUpdateVersion(store)).toBeNull();

    writeDismissedUpdateVersion('0.1.6', store);
    expect(store.dump()[UPDATE_DISMISS_KEY]).toBe('0.1.6');
    expect(readDismissedUpdateVersion(store)).toBe('0.1.6');

    writeDismissedUpdateVersion(null, store);
    expect(readDismissedUpdateVersion(store)).toBeNull();
  });

  it('ignores blank entries and broken storage', () => {
    expect(readDismissedUpdateVersion(memoryStorage({ [UPDATE_DISMISS_KEY]: '   ' }))).toBeNull();
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readDismissedUpdateVersion(broken)).toBeNull();
    expect(() => writeDismissedUpdateVersion('1.0.0', broken)).not.toThrow();
    expect(readDismissedUpdateVersion(null)).toBeNull();
  });
});
