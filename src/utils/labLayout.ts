import { AgentNode, AgentStatus } from '../types/hermes';

export interface DeskPlacement {
  position: [number, number, number];
  rotationY: number;
  wing: 'left' | 'right';
  deskLabel: string;
}

export const GATEWAY_CORE_POS: [number, number, number] = [0, 0, -5.2];

// 12 ergonomic lab workstations arranged in two wings flanking the central aisle
const DESK_SLOTS: DeskPlacement[] = [
  // Left Wing - Front to Back
  { position: [-3.4, 0, -1.8], rotationY: 0.32, wing: 'left', deskLabel: 'WS-01' },
  { position: [-6.7, 0, -1.8], rotationY: 0.18, wing: 'left', deskLabel: 'WS-02' },
  { position: [-3.4, 0, 1.8], rotationY: 0.28, wing: 'left', deskLabel: 'WS-03' },
  { position: [-6.7, 0, 1.8], rotationY: 0.15, wing: 'left', deskLabel: 'WS-04' },
  { position: [-3.4, 0, 5.4], rotationY: 0.25, wing: 'left', deskLabel: 'WS-05' },
  { position: [-6.7, 0, 5.4], rotationY: 0.12, wing: 'left', deskLabel: 'WS-06' },

  // Right Wing - Front to Back
  { position: [3.4, 0, -1.8], rotationY: -0.32, wing: 'right', deskLabel: 'WS-07' },
  { position: [6.7, 0, -1.8], rotationY: -0.18, wing: 'right', deskLabel: 'WS-08' },
  { position: [3.4, 0, 1.8], rotationY: -0.28, wing: 'right', deskLabel: 'WS-09' },
  { position: [6.7, 0, 1.8], rotationY: -0.15, wing: 'right', deskLabel: 'WS-10' },
  { position: [3.4, 0, 5.4], rotationY: -0.25, wing: 'right', deskLabel: 'WS-11' },
  { position: [6.7, 0, 5.4], rotationY: -0.12, wing: 'right', deskLabel: 'WS-12' },
];

export function getDeskSlot(index: number): DeskPlacement {
  if (index < DESK_SLOTS.length) {
    return DESK_SLOTS[index];
  }
  const extraRow = Math.floor((index - DESK_SLOTS.length) / 2);
  const side = index % 2 === 0 ? -1 : 1;
  return {
    position: [side * 5.0, 0, 8.6 + extraRow * 3.4],
    rotationY: side * -0.2,
    wing: side < 0 ? 'left' : 'right',
    deskLabel: `WS-${String(index + 1).padStart(2, '0')}`,
  };
}

export function getStatusMeta(status: AgentStatus | string): {
  color: string;
  emissive: string;
  label: string;
  badgeBg: string;
} {
  switch (status) {
    case 'thinking':
      return {
        color: '#38bdf8',
        emissive: '#0284c7',
        label: 'Suy nghĩ / LLM',
        badgeBg: 'rgba(56, 189, 248, 0.18)',
      };
    case 'tool_use':
      return {
        color: '#f59e0b',
        emissive: '#d97706',
        label: 'Chạy Tool',
        badgeBg: 'rgba(245, 158, 11, 0.18)',
      };
    case 'working':
      return {
        color: '#10b981',
        emissive: '#059669',
        label: 'Đang xử lý',
        badgeBg: 'rgba(16, 185, 129, 0.18)',
      };
    case 'completed':
      return {
        color: '#818cf8',
        emissive: '#4f46e5',
        label: 'Hoàn tất',
        badgeBg: 'rgba(129, 140, 248, 0.18)',
      };
    case 'idle':
    default:
      return {
        color: '#94a3b8',
        emissive: '#334155',
        label: 'Đang chờ',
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

export function computeAgentPositions(agents: AgentNode[]): Map<string, DeskPlacement> {
  const map = new Map<string, DeskPlacement>();
  agents.forEach((agent, index) => {
    map.set(agent.id, getDeskSlot(index));
  });
  return map;
}

export function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}

export function formatRelativeTime(unixSecs: number): string {
  if (!unixSecs) return '—';
  const diff = Math.max(0, Math.floor(Date.now() / 1000 - unixSecs));
  if (diff < 5) return 'vừa xong';
  if (diff < 60) return `${diff}s trước`;
  if (diff < 3600) return `${Math.floor(diff / 60)}p trước`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h trước`;
  return `${Math.floor(diff / 86400)}d trước`;
}
