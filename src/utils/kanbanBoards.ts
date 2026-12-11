import { invoke } from '@tauri-apps/api/core';
import type { KanbanBoardSummary, KanbanTask } from '../types/hermes';
import { isTauriEnv, resolveBridgeBase } from './snapshotSource';

export type BoardStatusFilter = 'all' | 'todo' | 'active' | 'done';

export type BoardKanbanColumn = 'todo' | 'running' | 'blocked' | 'done';

export const BOARD_KANBAN_COLUMNS: BoardKanbanColumn[] = ['todo', 'running', 'blocked', 'done'];

/** Raw statuses that count as "active" (running work or waiting). */
const ACTIVE_STATUSES = new Set(['in_progress', 'running', 'blocked']);

/** Map a raw task status to its kanban preview column. */
export function kanbanColumnOf(status: string): BoardKanbanColumn {
  if (status === 'done') return 'done';
  if (status === 'blocked') return 'blocked';
  if (status === 'in_progress' || status === 'running') return 'running';
  return 'todo';
}

export function boardStatusGroup(status: string): Exclude<BoardStatusFilter, 'all'> {
  if (status === 'done') return 'done';
  if (status === 'todo' || status === 'triage') return 'todo';
  if (ACTIVE_STATUSES.has(status)) return 'active';
  return 'todo';
}

/**
 * Board source of truth: on-demand Tauri command on desktop, read-only bridge
 * endpoint in the browser shell, empty list when neither is reachable.
 * Deliberately NOT part of the per-tick snapshot — fetched once per dialog open.
 */
export async function fetchKanbanBoards(): Promise<KanbanBoardSummary[]> {
  if (isTauriEnv()) {
    try {
      const boards = await invoke<KanbanBoardSummary[]>('get_kanban_boards');
      if (Array.isArray(boards)) return boards;
    } catch {
      // fall through to bridge attempt below
    }
  }
  try {
    const base = resolveBridgeBase();
    const res = await fetch(`${base}/api/kanban/boards`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const boards = (await res.json()) as KanbanBoardSummary[];
    return Array.isArray(boards) ? boards : [];
  } catch {
    return [];
  }
}

export interface BoardFilter {
  query: string;
  status: BoardStatusFilter;
  project?: string;
}

export interface FilteredBoard {
  board: KanbanBoardSummary;
  tasks: KanbanTask[];
}

/** Pure helper (unit-tested): text query matches id/title/assignee, case-insensitive. */
export function applyBoardFilter(boards: KanbanBoardSummary[], filter: BoardFilter): FilteredBoard[] {
  const q = filter.query.trim().toLowerCase();
  const out: FilteredBoard[] = [];
  for (const board of boards) {
    if (filter.project && filter.project !== 'all' && board.slug !== filter.project) continue;
    const tasks = board.tasks.filter((t) => {
      if (filter.status !== 'all' && boardStatusGroup(t.status) !== filter.status) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        (t.assignee ?? '').toLowerCase().includes(q)
      );
    });
    out.push({ board, tasks });
  }
  return out;
}
