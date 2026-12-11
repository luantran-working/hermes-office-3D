import { describe, expect, it } from 'vitest';
import { applyBoardFilter, boardStatusGroup, kanbanColumnOf } from './kanbanBoards';
import type { KanbanBoardSummary } from '../types/hermes';

function board(slug: string, titles: [string, string, string?][]): KanbanBoardSummary {
  return {
    slug,
    name: slug,
    color: '#38bdf8',
    total: titles.length,
    status_counts: {},
    tasks: titles.map(([id, status, title], i) => ({
      id: `${slug}-${id}`,
      title: title ?? `Task ${i}`,
      status,
      priority: 0,
      assignee: i === 0 ? 'default' : null,
      session_id: null,
      worker_pid: null,
      created_at: i,
      started_at: null,
      completed_at: null,
      last_failure_error: null,
    })),
  };
}

describe('boardStatusGroup', () => {
  it('maps raw statuses to todo/active/done', () => {
    expect(boardStatusGroup('todo')).toBe('todo');
    expect(boardStatusGroup('triage')).toBe('todo');
    expect(boardStatusGroup('in_progress')).toBe('active');
    expect(boardStatusGroup('running')).toBe('active');
    expect(boardStatusGroup('blocked')).toBe('active');
    expect(boardStatusGroup('done')).toBe('done');
  });
});

describe('applyBoardFilter', () => {
  const boards = [
    board('alpha', [['1', 'todo', 'Fix login bug'], ['2', 'done', 'Ship release']]),
    board('beta', [['1', 'blocked', 'Login page crash']]),
  ];

  it('returns all tasks without filter', () => {
    const out = applyBoardFilter(boards, { query: '', status: 'all' });
    expect(out).toHaveLength(2);
    expect(out[0].tasks).toHaveLength(2);
  });

  it('filters by status group', () => {
    const out = applyBoardFilter(boards, { query: '', status: 'done' });
    expect(out[0].tasks.map((t) => t.id)).toEqual(['alpha-2']);
    expect(out[1].tasks).toHaveLength(0);
  });

  it('matches text against title, id and assignee', () => {
    const byTitle = applyBoardFilter(boards, { query: 'crash', status: 'all' });
    expect(byTitle[1].tasks.map((t) => t.id)).toEqual(['beta-1']);
    const byAssignee = applyBoardFilter(boards, { query: 'DEFAULT', status: 'all' });
    expect(byAssignee[0].tasks.map((t) => t.id)).toEqual(['alpha-1']);
  });

  it('filters by project tab', () => {
    const out = applyBoardFilter(boards, { query: '', status: 'all', project: 'beta' });
    expect(out).toHaveLength(1);
    expect(out[0].board.slug).toBe('beta');
  });
});

describe('kanbanColumnOf', () => {
  it('splits running and blocked into their own columns', () => {
    expect(kanbanColumnOf('todo')).toBe('todo');
    expect(kanbanColumnOf('triage')).toBe('todo');
    expect(kanbanColumnOf('in_progress')).toBe('running');
    expect(kanbanColumnOf('running')).toBe('running');
    expect(kanbanColumnOf('blocked')).toBe('blocked');
    expect(kanbanColumnOf('done')).toBe('done');
  });
});
