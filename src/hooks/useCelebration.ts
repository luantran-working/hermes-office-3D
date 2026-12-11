import { useEffect, useRef, useState } from 'react';
import type { LabSnapshot } from '../types/hermes';
import { playCelebrationFanfare } from '../utils/soundEffects';
import type { CelebrationTrigger } from '../components/three/CelebrationFx';

interface CelebrationOptions {
  enabled: boolean;
  volume: number;
}

/**
 * Fires a CelebrationFx trigger on task-done / cron-run deltas between
 * consecutive snapshots. Sound reuses the existing alert bus
 * (playCelebrationFanfare); TTS stays with useLabNotifications so lines
 * never double-speak. Also listens for `hermes:celebrate` (test hook).
 */
export function useCelebration(snapshot: LabSnapshot, { enabled, volume }: CelebrationOptions) {
  const [celebration, setCelebration] = useState<CelebrationTrigger | null>(null);
  const keyRef = useRef(0);
  const prevKanbanRef = useRef<Map<string, string>>(new Map());
  const prevCronRef = useRef<Map<string, string | null>>(new Map());
  const prevStatusRef = useRef<Map<string, string>>(new Map());
  const primedRef = useRef(false);

  useEffect(() => {
    if (!snapshot.collected_at) return;
    if (!primedRef.current) {
      primedRef.current = true;
    } else if (enabled) {
      let kind: 'task' | 'cron' | null = null;
      // Kanban moved to done?
      if (prevKanbanRef.current.size > 0) {
        for (const t of snapshot.kanban_tasks) {
          const old = prevKanbanRef.current.get(t.id);
          if (old !== undefined && old !== 'done' && t.status === 'done') {
            kind = 'task';
            break;
          }
        }
      }
      // Finished agent session (working -> completed/idle)?
      if (!kind && prevStatusRef.current.size > 0) {
        for (const ag of snapshot.agents) {
          const old = prevStatusRef.current.get(ag.id);
          if (
            old !== undefined &&
            (old === 'thinking' || old === 'tool_use' || old === 'working') &&
            (ag.status === 'completed' || ag.status === 'idle')
          ) {
            kind = 'task';
            break;
          }
        }
      }
      // Cron job fired?
      if (!kind && prevCronRef.current.size > 0) {
        for (const job of snapshot.cron_jobs) {
          if (
            prevCronRef.current.has(job.id) &&
            prevCronRef.current.get(job.id) !== job.last_run_at &&
            job.last_run_at
          ) {
            kind = 'cron';
            break;
          }
        }
      }
      if (kind) {
        keyRef.current += 1;
        setCelebration({ key: keyRef.current, kind });
        playCelebrationFanfare(volume);
      }
    }

    const nextK = new Map<string, string>();
    for (const t of snapshot.kanban_tasks) nextK.set(t.id, t.status);
    prevKanbanRef.current = nextK;
    const nextC = new Map<string, string | null>();
    for (const j of snapshot.cron_jobs) nextC.set(j.id, j.last_run_at);
    prevCronRef.current = nextC;
    const nextS = new Map<string, string>();
    for (const ag of snapshot.agents) nextS.set(ag.id, ag.status);
    prevStatusRef.current = nextS;
  }, [snapshot, enabled, volume]);

  // Manual/test hook: window.dispatchEvent(new CustomEvent('hermes:celebrate', {detail:'task'}))
  useEffect(() => {
    const handler = (e: Event) => {
      if (!enabled) return;
      const kind = (e as CustomEvent).detail === 'cron' ? 'cron' : 'task';
      keyRef.current += 1;
      setCelebration({ key: keyRef.current, kind });
      playCelebrationFanfare(volume);
    };
    window.addEventListener('hermes:celebrate', handler);
    return () => window.removeEventListener('hermes:celebrate', handler);
  }, [enabled, volume]);

  return { celebration };
}
