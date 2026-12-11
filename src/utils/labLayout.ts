import { AgentNode, AgentStatus } from '../types/hermes';
import { getTranslations, Language } from './i18n';

export interface DeskPlacement {
  position: [number, number, number];
  rotationY: number;
  wing: 'left' | 'right';
  deskLabel: string;
}

export const GATEWAY_CORE_POS: [number, number, number] = [0, 0, -5.2];
export const CRON_STATION_POS: [number, number, number] = [8.7, 0, -2.5];

// Up to 20 ergonomic lab workstations arranged in two wings flanking the central aisle
const DESK_SLOTS: DeskPlacement[] = [
  // Row 1
  { position: [-3.4, 0, -1.8], rotationY: 0.32, wing: 'left', deskLabel: 'WS-01' },
  { position: [-6.7, 0, -1.8], rotationY: 0.18, wing: 'left', deskLabel: 'WS-02' },
  { position: [3.4, 0, -1.8], rotationY: -0.32, wing: 'right', deskLabel: 'WS-03' },
  { position: [6.7, 0, -1.8], rotationY: -0.18, wing: 'right', deskLabel: 'WS-04' },

  // Row 2
  { position: [-3.4, 0, 1.8], rotationY: 0.28, wing: 'left', deskLabel: 'WS-05' },
  { position: [-6.7, 0, 1.8], rotationY: 0.15, wing: 'left', deskLabel: 'WS-06' },
  { position: [3.4, 0, 1.8], rotationY: -0.28, wing: 'right', deskLabel: 'WS-07' },
  { position: [6.7, 0, 1.8], rotationY: -0.15, wing: 'right', deskLabel: 'WS-08' },

  // Row 3
  { position: [-3.4, 0, 5.4], rotationY: 0.25, wing: 'left', deskLabel: 'WS-09' },
  { position: [-6.7, 0, 5.4], rotationY: 0.12, wing: 'left', deskLabel: 'WS-10' },
  { position: [3.4, 0, 5.4], rotationY: -0.25, wing: 'right', deskLabel: 'WS-11' },
  { position: [6.7, 0, 5.4], rotationY: -0.12, wing: 'right', deskLabel: 'WS-12' },

  // Row 4 (for maxDesks = 20)
  { position: [-3.4, 0, 8.9], rotationY: 0.22, wing: 'left', deskLabel: 'WS-13' },
  { position: [-6.7, 0, 8.9], rotationY: 0.1, wing: 'left', deskLabel: 'WS-14' },
  { position: [3.4, 0, 8.9], rotationY: -0.22, wing: 'right', deskLabel: 'WS-15' },
  { position: [6.7, 0, 8.9], rotationY: -0.1, wing: 'right', deskLabel: 'WS-16' },

  // Row 5
  { position: [-3.4, 0, 12.3], rotationY: 0.18, wing: 'left', deskLabel: 'WS-17' },
  { position: [-6.7, 0, 12.3], rotationY: 0.08, wing: 'left', deskLabel: 'WS-18' },
  { position: [3.4, 0, 12.3], rotationY: -0.18, wing: 'right', deskLabel: 'WS-19' },
  { position: [6.7, 0, 12.3], rotationY: -0.08, wing: 'right', deskLabel: 'WS-20' },
];

export function getDeskSlot(index: number): DeskPlacement {
  if (index < DESK_SLOTS.length) {
    return DESK_SLOTS[index];
  }
  const extraRow = Math.floor((index - DESK_SLOTS.length) / 2);
  const side = index % 2 === 0 ? -1 : 1;
  return {
    position: [side * 5.0, 0, 15.6 + extraRow * 3.4],
    rotationY: side * -0.15,
    wing: side < 0 ? 'left' : 'right',
    deskLabel: `WS-${String(index + 1).padStart(2, '0')}`,
  };
}

export function getStatusMeta(status: AgentStatus | string, lang: Language = 'en'): {
  color: string;
  emissive: string;
  label: string;
  badgeBg: string;
} {
  const t = getTranslations(lang);
  switch (status) {
    case 'thinking':
      return {
        color: '#38bdf8',
        emissive: '#0284c7',
        label: t.statusThinking,
        badgeBg: 'rgba(56, 189, 248, 0.18)',
      };
    case 'tool_use':
      return {
        color: '#f59e0b',
        emissive: '#d97706',
        label: t.statusToolUse,
        badgeBg: 'rgba(245, 158, 11, 0.18)',
      };
    case 'working':
      return {
        color: '#10b981',
        emissive: '#059669',
        label: t.statusWorking,
        badgeBg: 'rgba(16, 185, 129, 0.18)',
      };
    case 'completed':
      return {
        color: '#818cf8',
        emissive: '#4f46e5',
        label: t.statusCompleted,
        badgeBg: 'rgba(129, 140, 248, 0.18)',
      };
    case 'idle':
    default:
      return {
        color: '#94a3b8',
        emissive: '#334155',
        label: t.statusIdle,
        badgeBg: 'rgba(148, 163, 184, 0.15)',
      };
  }
}

export function getChannelPalette(channel: string): {
  suit: string;
  trim: string;
  visor: string;
} {
  switch (channel) {
    case 'discord':
      return { suit: '#312e81', trim: '#818cf8', visor: '#a5b4fc' };
    case 'cron':
      return { suit: '#064e3b', trim: '#34d399', visor: '#6ee7b7' };
    case 'subagent':
      return { suit: '#78350f', trim: '#fbbf24', visor: '#fde68a' };
    case 'local':
    case 'cli':
    case 'tui':
      return { suit: '#0c4a6e', trim: '#38bdf8', visor: '#7dd3fc' };
    default:
      return { suit: '#1e293b', trim: '#cbd5e1', visor: '#94a3b8' };
  }
}

export interface SeatOptions {
  /**
   * Ids whose seats must be kept even when absent from `agents` (e.g. agents
   * hidden by the idle/project filter — they still exist, just not drawn).
   * Seats are only assigned to agents in the `agents` list.
   */
  retainIds?: Iterable<string>;
}

/**
 * Sticky seat registry: agent id -> desk slot index. Snapshot order from the
 * backend is unstable (it reshuffles as sessions change state), so seating
 * must NOT depend on array position — otherwise every reorder teleports the
 * whole room. Existing agents keep their slot; newcomers take the lowest
 * free slot in a deterministic order; departed agents release theirs.
 */
const seatByAgentId = new Map<string, number>();

/** Test/dev hook: clear the sticky registry (e.g. HMR remount, unit tests). */
export function resetSeatRegistry(): void {
  seatByAgentId.clear();
}

function isActiveStatus(status: string): boolean {
  return status === 'thinking' || status === 'tool_use' || status === 'working';
}

/**
 * Places agents into desk slots while clustering child sub-agents right next to
 * their parent agent so delegation handoffs stay visually grouped in pairs.
 *
 * Seating is sticky per agent id and immune to backend reorder: the input is
 * sorted deterministically (active sessions first, then oldest start, then id)
 * before the parent-child walk, so only genuinely new agents take new slots.
 */
export function computeAgentPositions(agents: AgentNode[], opts?: SeatOptions): Map<string, DeskPlacement> {
  const byId = new Map(agents.map((a) => [a.id, a]));
  const retain = new Set(opts?.retainIds ?? []);

  // Release seats only of agents truly gone (not merely filtered from view).
  for (const id of [...seatByAgentId.keys()]) {
    if (!byId.has(id) && !retain.has(id)) seatByAgentId.delete(id);
  }

  const childrenMap = new Map<string, AgentNode[]>();
  const roots: AgentNode[] = [];

  for (const agent of agents) {
    if (agent.parent_session_id && byId.has(agent.parent_session_id)) {
      const list = childrenMap.get(agent.parent_session_id) ?? [];
      list.push(agent);
      childrenMap.set(agent.parent_session_id, list);
    } else {
      roots.push(agent);
    }
  }

  // Deterministic order regardless of backend array order: working sessions
  // first (they must stay visible/correct), then oldest start, then id.
  const rank = (a: AgentNode): [number, number, string] => [
    isActiveStatus(a.status) ? 0 : 1,
    a.started_at || 0,
    a.id,
  ];
  const cmp = (x: AgentNode, y: AgentNode): number => {
    const [ax, bx, cx] = rank(x);
    const [ay, by, cy] = rank(y);
    return ax - ay || bx - by || (cx < cy ? -1 : cx > cy ? 1 : 0);
  };
  roots.sort(cmp);
  for (const kids of childrenMap.values()) kids.sort(cmp);

  const ordered: AgentNode[] = [];
  const visited = new Set<string>();
  const pushWithChildren = (node: AgentNode) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    ordered.push(node);
    const kids = childrenMap.get(node.id) ?? [];
    for (const kid of kids) {
      pushWithChildren(kid);
    }
  };

  for (const r of roots) pushWithChildren(r);
  for (const a of [...agents].sort(cmp)) pushWithChildren(a);

  const taken = new Set(seatByAgentId.values());
  let nextFree = 0;
  const claimFree = (): number => {
    while (taken.has(nextFree)) nextFree += 1;
    taken.add(nextFree);
    return nextFree;
  };

  const map = new Map<string, DeskPlacement>();
  for (const agent of ordered) {
    let slot = seatByAgentId.get(agent.id);
    if (slot === undefined) {
      slot = claimFree();
      seatByAgentId.set(agent.id, slot);
    }
    map.set(agent.id, getDeskSlot(slot));
  }
  return map;
}

export function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}

export function formatRelativeTime(unixSecs: number, lang: Language = 'en'): string {
  if (!unixSecs) return '—';
  const diff = Math.max(0, Math.floor(Date.now() / 1000 - unixSecs));
  if (lang === 'vi') {
    if (diff < 5) return 'vừa xong';
    if (diff < 60) return `${diff}s trước`;
    if (diff < 3600) return `${Math.floor(diff / 60)}p trước`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h trước`;
    return `${Math.floor(diff / 86400)}d trước`;
  }
  if (diff < 5) return 'just now';
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}
