import { useEffect, useRef } from 'react';
import type { AgentNode, CameraPreset } from '../types/hermes';
import type { AutoFocusAgentSetting } from '../utils/settingsStorage';

/** Minimum gap between two automatic camera jumps (user-tuned: ~3s). */
export const AUTO_FOCUS_DELAY_MS = 3000;
const QUEUE_LIMIT = 8;
const POLL_MS = 500;

const ACTIVE_STATUSES = new Set<AgentNode['status']>(['thinking', 'tool_use', 'working']);

export interface AgentActivity {
  status: AgentNode['status'];
  hasError: boolean;
}

export interface AutoFocusEvent {
  agentId: string;
  kind: 'error' | 'task';
}

export function snapshotActivity(agents: AgentNode[]): Map<string, AgentActivity> {
  const map = new Map<string, AgentActivity>();
  for (const agent of agents) {
    map.set(agent.id, { status: agent.status, hasError: agent.has_error });
  }
  return map;
}

/**
 * Compare two telemetry samples and return the agents that deserve a camera
 * jump: a fresh error (highest priority) or an employee that just went from
 * idle/completed to doing work. A brand-new agent that is already active counts
 * as a task, so spawned workers get the spotlight too.
 */
export function diffAgentActivity(
  prev: Map<string, AgentActivity>,
  agents: AgentNode[]
): AutoFocusEvent[] {
  const events: AutoFocusEvent[] = [];
  for (const agent of agents) {
    const before = prev.get(agent.id);
    const activeNow = ACTIVE_STATUSES.has(agent.status);
    if (!before) {
      if (activeNow) events.push({ agentId: agent.id, kind: 'task' });
      continue;
    }
    if (agent.has_error && !before.hasError) {
      events.push({ agentId: agent.id, kind: 'error' });
      continue;
    }
    if (activeNow && !ACTIVE_STATUSES.has(before.status)) {
      events.push({ agentId: agent.id, kind: 'task' });
    }
  }
  return events;
}

/** Errors outrank tasks; within a kind the earliest request wins. */
export function pickNextFocusIndex(queue: AutoFocusEvent[]): number {
  const errorIndex = queue.findIndex((entry) => entry.kind === 'error');
  return errorIndex >= 0 ? errorIndex : 0;
}

/**
 * Pop the next entry worth focusing, dropping stale ones (the employee went
 * idle or the error cleared while it waited). Returns null while the spacing
 * delay has not elapsed, so callers can tick freely.
 */
export function drainFocusQueue(
  queue: AutoFocusEvent[],
  byId: Map<string, AgentNode>,
  now: number,
  lastFocusAt: number,
  delayMs: number
): AutoFocusEvent | null {
  if (queue.length === 0) return null;
  if (now - lastFocusAt < delayMs) return null;
  while (queue.length > 0) {
    const [candidate] = queue.splice(pickNextFocusIndex(queue), 1);
    const agent = byId.get(candidate.agentId);
    if (!agent) continue;
    if (candidate.kind === 'task' && !ACTIVE_STATUSES.has(agent.status)) continue;
    if (candidate.kind === 'error' && !agent.has_error) continue;
    return candidate;
  }
  return null;
}

interface AutoFocusOptions {
  mode: AutoFocusAgentSetting;
  agents: AgentNode[];
  selectedAgentId: string | null;
  cameraPreset: CameraPreset;
  setSelectedAgentId: (id: string | null) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  delayMs?: number;
}

/**
 * Automatically focuses the camera on an employee when it starts a task or
 * raises an error. Jumps are queued and spaced by ``delayMs`` so parallel
 * agents cannot whip the camera around. A manual selection (clicking another
 * employee) suppresses auto-focus until the user clears it or picks another
 * camera preset, so the camera never fights the operator.
 */
export function useAutoFocusAgent({
  mode,
  agents,
  selectedAgentId,
  cameraPreset,
  setSelectedAgentId,
  setCameraPreset,
  delayMs = AUTO_FOCUS_DELAY_MS,
}: AutoFocusOptions): void {
  const prevRef = useRef<Map<string, AgentActivity> | null>(null);
  const agentsRef = useRef(agents);
  agentsRef.current = agents;
  const queueRef = useRef<AutoFocusEvent[]>([]);
  const lastFocusAtRef = useRef(0);
  const autoSelectedRef = useRef<string | null>(null);
  const suppressedRef = useRef(false);

  // Sample-to-sample diff → enqueue.
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = snapshotActivity(agents);
    if (mode === 'off') {
      queueRef.current = [];
      return;
    }
    if (!prev) return; // first sample is history, not news
    const events = diffAgentActivity(prev, agents).filter(
      (event) => mode === 'tasks' || event.kind === 'error'
    );
    for (const event of events) {
      if (queueRef.current.some((queued) => queued.agentId === event.agentId)) continue;
      queueRef.current.push(event);
    }
    if (queueRef.current.length > QUEUE_LIMIT) {
      queueRef.current = queueRef.current.slice(-QUEUE_LIMIT);
    }
  }, [agents, mode]);

  // A selection we did not make is the operator's → stand down until cleared.
  useEffect(() => {
    if (selectedAgentId === null) {
      suppressedRef.current = false;
      autoSelectedRef.current = null;
      return;
    }
    if (selectedAgentId !== autoSelectedRef.current) {
      suppressedRef.current = true;
      autoSelectedRef.current = null;
      queueRef.current = [];
    }
  }, [selectedAgentId]);

  // Any non-focus preset is a deliberate camera choice → resume auto-focus.
  useEffect(() => {
    if (cameraPreset !== 'focus') {
      suppressedRef.current = false;
      autoSelectedRef.current = null;
      queueRef.current = [];
    }
  }, [cameraPreset]);

  // Spaced worker: fires at most one queue entry per ``delayMs``.
  useEffect(() => {
    if (mode === 'off') return;
    const timer = window.setInterval(() => {
      if (suppressedRef.current) return;
      const queue = queueRef.current;
      if (queue.length === 0) return;
      const now = Date.now();
      if (now - lastFocusAtRef.current < delayMs) return;

      const byId = new Map(agentsRef.current.map((agent) => [agent.id, agent]));
      const picked = drainFocusQueue(
        queue,
        byId,
        now,
        lastFocusAtRef.current,
        delayMs
      );
      if (!picked) return;

      lastFocusAtRef.current = now;
      autoSelectedRef.current = picked.agentId;
      setSelectedAgentId(picked.agentId);
      setCameraPreset('focus');
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [delayMs, mode, setCameraPreset, setSelectedAgentId]);
}
