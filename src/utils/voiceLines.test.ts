import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildEnglishVoiceLine,
  buildVietnameseVoiceLine,
  buildVoiceLine,
  type VoiceScenario,
} from './voiceLines';

const SCENARIOS: VoiceScenario[] = [
  'completed',
  'error',
  'started',
  'thinking',
  'tool_use',
  'delegation',
  'gateway_online',
  'gateway_offline',
  'cron',
  'kanban_added',
  'kanban_done',
  'coffee',
  'restroom',
  'pet_cat',
  'pet_dog',
  'core',
  'sample',
];

const TASK_SCENARIOS: VoiceScenario[] = [
  'completed',
  'error',
  'started',
  'thinking',
  'tool_use',
  'delegation',
  'cron',
  'kanban_added',
  'kanban_done',
];

const ctx = { agent: 'Nguyễn Văn A', task: 'sửa lỗi đăng nhập', tool: 'grep' };

describe('voiceLines', () => {
  beforeEach(() => {
    // Pin variant rotation so assertions hit a known phrasing.
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds a non-empty Vietnamese line for every scenario', () => {
    for (const scenario of SCENARIOS) {
      const line = buildVietnameseVoiceLine(scenario, ctx);
      expect(line.trim().length, scenario).toBeGreaterThan(0);
    }
  });

  it('builds a non-empty English line for every scenario', () => {
    for (const scenario of SCENARIOS) {
      expect(buildEnglishVoiceLine(scenario, ctx).trim().length, scenario).toBeGreaterThan(0);
    }
  });

  it('keeps Vietnamese diacritics in task and agent tokens', () => {
    for (const scenario of TASK_SCENARIOS) {
      expect(buildVietnameseVoiceLine(scenario, ctx), scenario).toContain('sửa lỗi đăng nhập');
    }
    expect(buildVietnameseVoiceLine('error', ctx)).toContain('Nguyễn Văn A');
  });

  it('dispatches on language', () => {
    expect(buildVoiceLine('vi', 'completed', ctx)).toContain('sửa lỗi đăng nhập');
    expect(buildVoiceLine('en', 'completed', ctx)).toContain('sửa lỗi đăng nhập');
    expect(buildVoiceLine('vi', 'completed')).toMatch(/công việc hiện tại/);
    expect(buildVoiceLine('en', 'completed')).toMatch(/the current task/);
  });

  it('falls back to localized placeholders when context is empty', () => {
    expect(buildVietnameseVoiceLine('completed')).toMatch(/công việc hiện tại/);
    expect(buildEnglishVoiceLine('completed')).toMatch(/the current task/);
  });

  it('strips markdown noise from speech tokens', () => {
    const line = buildVietnameseVoiceLine('error', { agent: '##agent_7', task: '#123_task-name' });
    expect(line).not.toContain('#');
    expect(line).toContain('agent 7');
  });
});
