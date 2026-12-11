import { useEffect, useMemo, useRef, useState } from 'react';
import { KanbanSquare, X } from 'lucide-react';
import type { KanbanBoardSummary, KanbanTask } from '../../types/hermes';
import type { Translations } from '../../utils/i18n';
import { useModalA11y } from '../../hooks/useModalA11y';
import {
  applyBoardFilter,
  BOARD_KANBAN_COLUMNS,
  fetchKanbanBoards,
  kanbanColumnOf,
  type BoardKanbanColumn,
  type BoardStatusFilter,
} from '../../utils/kanbanBoards';

interface BoardDialogProps {
  tr: Translations;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const COLUMN_COLOR: Record<BoardKanbanColumn, string> = {
  todo: '#f59e0b',
  running: '#38bdf8',
  blocked: '#ef4444',
  done: '#10b981',
};

export function BoardDialog({ tr, onClose, onToast }: BoardDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(dialogRef, onClose);

  const [boards, setBoards] = useState<KanbanBoardSummary[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<BoardStatusFilter>('all');
  const [project, setProject] = useState<string>('all');
  const [selected, setSelected] = useState<{ board: KanbanBoardSummary; task: KanbanTask } | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetchKanbanBoards()
      .then((list) => {
        if (!cancelled) {
          setBoards(list);
          setLoadError(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBoards([]);
          setLoadError(true);
          onToast(String(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, onToast]);

  const filtered = useMemo(
    () => (boards ? applyBoardFilter(boards, { query, status, project }) : []),
    [boards, query, status, project]
  );
  const totalCards = useMemo(
    () => (boards ?? []).reduce((n, b) => n + b.total, 0),
    [boards]
  );

  const visibleTasks = useMemo(
    () => filtered.flatMap(({ board, tasks }) => tasks.map((task) => ({ board, task }))),
    [filtered]
  );

  const columns = useMemo(() => {
    const grouped: Record<BoardKanbanColumn, { board: KanbanBoardSummary; task: KanbanTask }[]> = {
      todo: [],
      running: [],
      blocked: [],
      done: [],
    };
    for (const item of visibleTasks) {
      grouped[kanbanColumnOf(item.task.status)].push(item);
    }
    return grouped;
  }, [visibleTasks]);

  const columnLabels: Record<BoardKanbanColumn, string> = {
    todo: tr.boardColTodo,
    running: tr.boardColRunning,
    blocked: tr.boardColBlocked,
    done: tr.boardColDone,
  };

  const filters: { key: BoardStatusFilter; label: string }[] = [
    { key: 'all', label: tr.boardFilterAll },
    { key: 'todo', label: tr.boardFilterTodo },
    { key: 'active', label: tr.boardFilterActive },
    { key: 'done', label: tr.boardFilterDone },
  ];

  const tabs = useMemo(() => {
    const list = boards ?? [];
    return [
      { slug: 'all', name: tr.boardFilterAll, color: '#818cf8', count: totalCards },
      ...list.map((b) => ({
        slug: b.slug,
        name: b.name,
        color: b.color,
        count: filtered.find((f) => f.board.slug === b.slug)?.tasks.length ?? b.total,
      })),
    ];
  }, [boards, filtered, totalCards, tr.boardFilterAll]);

  const onTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    let next = index;
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    setProject(tabs[next].slug);
    tabRefs.current[next]?.focus();
  };

  return (
    <>
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className={`dialog-modal board-dialog board-dialog-wide${selected ? ' with-drawer' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={tr.boardTitle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div className="settings-title">
            <KanbanSquare size={15} color="#818cf8" />
            {tr.boardTitle}
            {boards !== null && (
              <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                {tr.boardCards(totalCards)}
              </span>
            )}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Esc"
            aria-label={tr.closeDialog}
          >
            <X size={13} />
          </button>
        </div>

        <div className="board-toolbar">
          <input
            type="search"
            className="search-box board-search"
            value={query}
            placeholder={tr.boardSearch}
            aria-label={tr.boardSearch}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="segmented-group board-status-filter" role="group" aria-label={tr.boardTitle}>
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`seg-btn ${status === f.key ? 'active' : ''}`}
                aria-pressed={status === f.key}
                onClick={() => setStatus(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="board-tabs" role="tablist" aria-label={tr.boardProjects}>
          {tabs.map((t, i) => (
            <button
              key={t.slug}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              aria-selected={project === t.slug}
              tabIndex={project === t.slug ? 0 : -1}
              className={`board-tab ${project === t.slug ? 'active' : ''}`}
              onClick={() => setProject(t.slug)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
            >
              <span
                aria-hidden="true"
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: t.color,
                  flexShrink: 0,
                }}
              />
              <span className="board-tab-name">{t.name}</span>
              <span className="mono board-tab-count">{t.count}</span>
            </button>
          ))}
        </div>

        {boards === null && (
          <div className="event-row" style={{ color: 'var(--text-muted)' }}>
            {tr.boardLoading}
          </div>
        )}

        {boards !== null && loadError && (
          <div className="event-row" style={{ color: '#f87171' }}>
            {tr.boardLoadError}{' '}
            <button
              type="button"
              className="btn"
              style={{ padding: '2px 8px', fontSize: '10.5px' }}
              onClick={() => {
                setBoards(null);
                setLoadError(false);
                setAttempt((n) => n + 1);
              }}
            >
              {tr.boardRetry}
            </button>
          </div>
        )}

        {boards !== null && (
          <div
            className="board-kanban"
            role="tabpanel"
            aria-label={tabs.find((t) => t.slug === project)?.name ?? tr.boardFilterAll}
          >
            {BOARD_KANBAN_COLUMNS.map((col) => {
              const items = columns[col];
              return (
                <section key={col} className="board-col" aria-label={columnLabels[col]}>
                  <header className="board-col-head">
                    <span className="board-col-dot" aria-hidden="true" style={{ background: COLUMN_COLOR[col] }} />
                    <span className="board-col-title">{columnLabels[col]}</span>
                    <span className="mono board-col-count">{items.length}</span>
                  </header>
                  <div className="board-col-body">
                    {items.length === 0 ? (
                      <div className="board-empty">{tr.boardEmptyColumn}</div>
                    ) : (
                      items.map(({ board, task }) => (
                        <button
                          key={`${board.slug}:${task.id}`}
                          type="button"
                          className="board-card"
                          aria-label={`${task.id} ${task.title}`}
                          aria-haspopup="dialog"
                          onClick={() => setSelected({ board, task })}
                        >
                          <span className="board-card-head">
                            <span className="mono board-card-id">{task.id}</span>
                            <span
                              className="mono board-badge"
                              style={{ color: COLUMN_COLOR[col], borderColor: COLUMN_COLOR[col] }}
                            >
                              {task.status.toUpperCase()}
                            </span>
                          </span>
                          <span className="board-card-title">{task.title}</span>
                          <span className="mono board-card-meta">
                            <span className="board-card-proj" style={{ color: board.color }}>
                              {board.name}
                            </span>
                            {task.assignee && <span>@{task.assignee}</span>}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
    {selected && (
      <TaskDrawer
        board={selected.board}
        task={selected.task}
        onClose={() => setSelected(null)}
      />
    )}
    </>
  );
}

function formatTaskTs(ts: number | null): string {
  if (ts == null) return '—';
  const ms = ts > 1e12 ? ts : ts * 1000;
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ts);
  }
}

function TaskDrawer({
  board,
  task,
  onClose,
}: {
  board: KanbanBoardSummary;
  task: KanbanTask;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  const rows: { label: string; value: React.ReactNode }[] = [
    { label: 'ID', value: <span className="mono">{task.id}</span> },
    {
      label: 'Board',
      value: <span style={{ color: board.color }}>{board.name}</span>,
    },
    { label: 'Status', value: <span className="mono">{task.status.toUpperCase()}</span> },
    { label: 'Priority', value: <span className="mono">P{task.priority}</span> },
    { label: 'Assignee', value: task.assignee ? `@${task.assignee}` : '—' },
    { label: 'Session', value: <span className="mono">{task.session_id ?? '—'}</span> },
    { label: 'Worker PID', value: <span className="mono">{task.worker_pid ?? '—'}</span> },
    { label: 'Created', value: <span className="mono">{formatTaskTs(task.created_at)}</span> },
    { label: 'Started', value: <span className="mono">{formatTaskTs(task.started_at)}</span> },
    { label: 'Completed', value: <span className="mono">{formatTaskTs(task.completed_at)}</span> },
  ];

  return (
    <div
      className="board-drawer"
      role="dialog"
      aria-modal="false"
      aria-label={`${task.id} ${task.title}`}
      onKeyDown={onKeyDown}
    >
      <div className="board-drawer-head">
        <span className="mono board-card-id">{task.id}</span>
        <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close task detail">
          <X size={13} />
        </button>
      </div>
      <div className="board-drawer-title">{task.title}</div>
      <dl className="board-drawer-rows">
        {rows.map((r) => (
          <div key={r.label} className="board-drawer-row">
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      {task.last_failure_error && (
        <div className="board-drawer-error">
          <div className="board-drawer-error-title">Last error</div>
          <div className="mono">{task.last_failure_error}</div>
        </div>
      )}
    </div>
  );
}
