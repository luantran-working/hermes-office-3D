import { describe, expect, it } from 'vitest';
import type { AgentNode } from '../types/hermes';
import {
  AUTO_FOCUS_DELAY_MS,
  diffAgentActivity,
  drainFocusQueue,
  pickNextFocusIndex,
  snapshotActivity,
} from './useAutoFocusAgent';

function makeAgent(
  id: string,
  status: AgentNode['status'],
  hasError = false
): AgentNode {
  return {
    id,
    name: id,
    channel: 'local',
    role: 'worker',
    model: 'test',
    parent_session_id: null,
    cwd: null,
    project_name: null,
    project_color: null,
    status,
    current_tool: null,
    current_thought: '',
    title: '',
    message_count: 0,
    tool_call_count: 0,
    input_tokens: 0,
    output_tokens: 0,
    started_at: 0,
    last_activity_at: 0,
    has_active_lease: false,
    has_error: hasError,
    last_error: null,
    active_processes: [],
    recent_steps: [],
  };
}

describe('auto-focus agent detection', () => {
  it('emits a task event when an employee leaves idle for active work', () => {
    const prev = snapshotActivity([makeAgent('a', 'idle')]);
    const events = diffAgentActivity(prev, [makeAgent('a', 'working')]);
    expect(events).toEqual([{ agentId: 'a', kind: 'task' }]);
  });

  it('stays quiet while an employee keeps working', () => {
    const prev = snapshotActivity([makeAgent('a', 'working')]);
    expect(diffAgentActivity(prev, [makeAgent('a', 'working')])).toEqual([]);
    expect(diffAgentActivity(prev, [makeAgent('a', 'thinking')])).toEqual([]);
  });

  it('treats a completion → new task cycle as a fresh task', () => {
    const prev = snapshotActivity([makeAgent('a', 'completed')]);
    expect(diffAgentActivity(prev, [makeAgent('a', 'tool_use')])).toEqual([
      { agentId: 'a', kind: 'task' },
    ]);
  });

  it('prioritises a rising error over a task transition', () => {
    const prev = snapshotActivity([makeAgent('a', 'idle')]);
    const events = diffAgentActivity(prev, [makeAgent('a', 'working', true)]);
    expect(events).toEqual([{ agentId: 'a', kind: 'error' }]);
  });

  it('does not re-emit an error that was already present', () => {
    const prev = snapshotActivity([makeAgent('a', 'working', true)]);
    expect(diffAgentActivity(prev, [makeAgent('a', 'working', true)])).toEqual([]);
  });

  it('spotlights a brand-new agent that is already active', () => {
    const prev = snapshotActivity([makeAgent('a', 'idle')]);
    expect(diffAgentActivity(prev, [makeAgent('a', 'idle'), makeAgent('b', 'working')])).toEqual([
      { agentId: 'b', kind: 'task' },
    ]);
  });

  it('picks queued errors before tasks', () => {
    const queue = [
      { agentId: 'task-1', kind: 'task' as const },
      { agentId: 'err-1', kind: 'error' as const },
    ];
    expect(pickNextFocusIndex(queue)).toBe(1);
    expect(pickNextFocusIndex([{ agentId: 'task-1', kind: 'task' as const }])).toBe(0);
  });

  it('spaces automatic jumps by 3 seconds', () => {
    expect(AUTO_FOCUS_DELAY_MS).toBe(3000);
  });

  it('holds the queue until the delay elapses, then fires', () => {
    const byId = new Map([
      ['a', makeAgent('a', 'working')],
      ['b', makeAgent('b', 'working')],
    ]);
    const queue = [
      { agentId: 'a', kind: 'task' as const },
      { agentId: 'b', kind: 'task' as const },
    ];
    expect(drainFocusQueue(queue, byId, 1000, 0, 3000)).toBeNull();
    expect(queue).toHaveLength(2);

    expect(drainFocusQueue(queue, byId, 3000, 0, 3000)).toEqual({
      agentId: 'a',
      kind: 'task',
    });
    // Second jump waits for the next window.
    expect(drainFocusQueue(queue, byId, 4000, 3000, 3000)).toBeNull();
    expect(drainFocusQueue(queue, byId, 6000, 3000, 3000)).toEqual({
      agentId: 'b',
      kind: 'task',
    });
  });

  it('drops queue entries whose agent went idle and focuses the next live one', () => {
    const byId = new Map([
      ['a', makeAgent('a', 'idle')],
      ['b', makeAgent('b', 'thinking')],
    ]);
    const queue = [
      { agentId: 'a', kind: 'task' as const },
      { agentId: 'b', kind: 'task' as const },
    ];
    expect(drainFocusQueue(queue, byId, 3000, 0, 3000)).toEqual({
      agentId: 'b',
      kind: 'task',
    });
    expect(queue).toHaveLength(0);
  });
});
