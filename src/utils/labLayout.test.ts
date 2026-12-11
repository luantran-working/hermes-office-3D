import { beforeEach, describe, expect, it } from 'vitest';
import { computeAgentPositions, resetSeatRegistry } from './labLayout';
import type { AgentNode, AgentStatus } from '../types/hermes';

let seq = 0;

function agent(
  id: string,
  status: AgentStatus = 'idle',
  extra?: Partial<AgentNode>
): AgentNode {
  seq += 1;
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
    title: id,
    message_count: 0,
    tool_call_count: 0,
    input_tokens: 0,
    output_tokens: 0,
    started_at: 1000 + seq,
    last_activity_at: 1000 + seq,
    has_active_lease: false,
    has_error: false,
    last_error: null,
    active_processes: [],
    recent_steps: [],
    ...extra,
  };
}

const slotOf = (m: Map<string, { deskLabel: string }>, id: string) =>
  m.get(id)?.deskLabel;

beforeEach(() => {
  resetSeatRegistry();
});

describe('computeAgentPositions (sticky seats)', () => {
  it('keeps seats when backend reshuffles input order', () => {
    const a = agent('a', 'working');
    const b = agent('b', 'idle');
    const c = agent('c', 'working');
    const first = computeAgentPositions([a, b, c]);
    const seats = [slotOf(first, 'a'), slotOf(first, 'b'), slotOf(first, 'c')];

    const second = computeAgentPositions([c, a, b]);
    expect([slotOf(second, 'a'), slotOf(second, 'b'), slotOf(second, 'c')]).toEqual(
      seats
    );

    const third = computeAgentPositions([b, c, a]);
    expect([slotOf(third, 'a'), slotOf(third, 'b'), slotOf(third, 'c')]).toEqual(
      seats
    );
  });

  it('gives newcomers the lowest free slot and recycles departed seats', () => {
    const a = agent('a');
    const b = agent('b');
    const first = computeAgentPositions([a, b]);
    expect(slotOf(first, 'a')).toBe('WS-01');
    expect(slotOf(first, 'b')).toBe('WS-02');

    // b leaves, c arrives -> c reuses WS-02, a stays put.
    const c = agent('c');
    const second = computeAgentPositions([a, c]);
    expect(slotOf(second, 'a')).toBe('WS-01');
    expect(slotOf(second, 'c')).toBe('WS-02');
  });

  it('retains seats of filtered-out agents via retainIds', () => {
    const a = agent('a');
    const b = agent('b');
    computeAgentPositions([a, b]);

    // b hidden by filter but still exists -> seat kept; newcomer takes WS-03.
    const c = agent('c');
    const visible = computeAgentPositions([a, c], { retainIds: ['a', 'b', 'c'] });
    expect(slotOf(visible, 'a')).toBe('WS-01');
    expect(slotOf(visible, 'c')).toBe('WS-03');

    // b returns -> back to its old seat.
    const back = computeAgentPositions([a, b, c], { retainIds: ['a', 'b', 'c'] });
    expect(slotOf(back, 'b')).toBe('WS-02');
    expect(slotOf(back, 'c')).toBe('WS-03');
  });

  it('seats a child right after its parent on first assignment', () => {
    const parent = agent('parent', 'working', { started_at: 100 });
    const child = agent('child', 'working', {
      parent_session_id: 'parent',
      started_at: 200,
    });
    const other = agent('other', 'idle', { started_at: 50 });
    const m = computeAgentPositions([other, child, parent]);
    const labels = ['WS-01', 'WS-02', 'WS-03', 'WS-04'];
    const parentIdx = labels.indexOf(slotOf(m, 'parent')!);
    const childIdx = labels.indexOf(slotOf(m, 'child')!);
    expect(childIdx).toBe(parentIdx + 1);
  });
});
