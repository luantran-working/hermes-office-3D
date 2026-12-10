import { Dispatch, SetStateAction, useCallback, useEffect, useRef } from 'react';
import type { AgentNode, LabSnapshot } from '../types/hermes';
import type { LabSettings } from '../utils/settingsStorage';
import { dispatchOsNotification } from '../utils/notifications';
import { playNotificationChime } from '../utils/soundEffects';
import type { useVoiceAnnouncer } from './useVoiceAnnouncer';

type SayVoice = ReturnType<typeof useVoiceAnnouncer>['sayVoice'];
type RequestedTab =
  | 'inspector'
  | 'chat'
  | 'telemetry'
  | 'board'
  | 'tree'
  | 'stream'
  | 'procs'
  | null;

interface DesktopNotifierOptions {
  settings: LabSettings;
  setSettings: Dispatch<SetStateAction<LabSettings>>;
  setSelectedAgentId: Dispatch<SetStateAction<string | null>>;
  setRequestedTab: Dispatch<SetStateAction<RequestedTab>>;
}

/**
 * OS notification dispatcher that respects the "desktop notifications" setting
 * and stays quiet while the window is focused (except for errors).
 */
export function useDesktopNotifier({
  settings,
  setSettings,
  setSelectedAgentId,
  setRequestedTab,
}: DesktopNotifierOptions) {
  return useCallback(
    (title: string, body: string, tagAgentId?: string) => {
      if (!settings.desktopNotifications) return;
      const isFocused = !document.hidden && (document.hasFocus?.() ?? true);
      if (isFocused && !title.startsWith('Error')) return;
      void dispatchOsNotification(title, body, () => {
        if (tagAgentId) {
          setSelectedAgentId(tagAgentId);
          setRequestedTab('chat');
          setSettings((prev) => ({ ...prev, showHudPanels: true }));
        }
      });
    },
    [settings.desktopNotifications, setSettings, setSelectedAgentId, setRequestedTab]
  );
}

interface LabNotificationsOptions {
  snapshot: LabSnapshot;
  soundEnabled: boolean;
  alertVol: number;
  sayVoice: SayVoice;
  sendDesktopNotification: (title: string, body: string, tagAgentId?: string) => void;
}

/**
 * Watches consecutive telemetry snapshots and fires the sound chime, voice line
 * and OS notification for the first meaningful delta (error, finished session,
 * kanban movement, delegation, cron run, gateway flap, tool use...).
 */
export function useLabNotifications({
  snapshot,
  soundEnabled,
  alertVol,
  sayVoice,
  sendDesktopNotification,
}: LabNotificationsOptions) {
  const prevStatusMapRef = useRef<Map<string, string>>(new Map());
  const prevToolMapRef = useRef<Map<string, string | null>>(new Map());
  const prevGatewayRef = useRef<boolean | null>(null);
  const prevCronRunMapRef = useRef<Map<string, string | null>>(new Map());
  const prevKanbanMapRef = useRef<Map<string, string>>(new Map());
  const prevDelegationCountRef = useRef<number>(0);
  const prevErrorCountRef = useRef<number>(0);

  useEffect(() => {
    if (!snapshot.collected_at) return;
    const prevMap = prevStatusMapRef.current;
    const prevToolMap = prevToolMapRef.current;

    if (prevMap.size > 0 && soundEnabled) {
      let finishedAgent: AgentNode | null = null;
      let startedAgent: AgentNode | null = null;
      let delegatedAgent: AgentNode | null = null;
      let toolAgent: AgentNode | null = null;
      let thinkingAgent: AgentNode | null = null;

      for (const ag of snapshot.agents) {
        const oldStatus = prevMap.get(ag.id);
        const oldTool = prevToolMap.get(ag.id);

        if (
          (oldStatus === 'thinking' || oldStatus === 'tool_use' || oldStatus === 'working') &&
          (ag.status === 'completed' || ag.status === 'idle')
        ) {
          finishedAgent = ag;
        }
        if (
          (!oldStatus || oldStatus === 'idle' || oldStatus === 'completed') &&
          (ag.status === 'thinking' || ag.status === 'tool_use' || ag.status === 'working')
        ) {
          if (!oldStatus && ag.parent_session_id) {
            delegatedAgent = ag;
          } else if (ag.status === 'thinking' && oldStatus === 'idle') {
            thinkingAgent = ag;
          } else {
            startedAgent = ag;
          }
        }
        if (
          ag.status === 'tool_use' &&
          ag.current_tool &&
          (oldStatus !== 'tool_use' || oldTool !== ag.current_tool)
        ) {
          toolAgent = ag;
        }
      }

      const erroredAgents = snapshot.agents.filter((a) => a.has_error);
      const errCount = erroredAgents.length;

      let triggeredCronName: string | null = null;
      for (const job of snapshot.cron_jobs) {
        if (
          prevCronRunMapRef.current.has(job.id) &&
          prevCronRunMapRef.current.get(job.id) !== job.last_run_at &&
          job.last_run_at
        ) {
          triggeredCronName = job.name;
          break;
        }
      }

      let doneKanbanTitle: string | null = null;
      let newKanbanTitle: string | null = null;
      if (prevKanbanMapRef.current.size > 0) {
        for (const task of snapshot.kanban_tasks) {
          const oldK = prevKanbanMapRef.current.get(task.id);
          if (!oldK) newKanbanTitle = task.title;
          else if (oldK !== 'done' && task.status === 'done') doneKanbanTitle = task.title;
        }
      }

      const gatewayChanged =
        prevGatewayRef.current !== null && prevGatewayRef.current !== snapshot.gateway.running;
      const delegationAdded =
        prevDelegationCountRef.current > 0 &&
        snapshot.delegations.length > prevDelegationCountRef.current;

      if (errCount > prevErrorCountRef.current) {
        playNotificationChime('error', alertVol);
        const errAg = erroredAgents[0];
        if (errAg) {
          sayVoice('error', { agent: errAg.name, task: errAg.title || errAg.id }, errAg.id.charCodeAt(0));
          sendDesktopNotification(
            `Error: ${errAg.name}`,
            errAg.last_error || errAg.title || 'Agent execution error',
            errAg.id
          );
        }
      } else if (finishedAgent) {
        playNotificationChime('success', alertVol);
        sayVoice(
          'completed',
          { agent: finishedAgent.name, task: finishedAgent.title || finishedAgent.id },
          finishedAgent.id.charCodeAt(0)
        );
        sendDesktopNotification(
          `Completed: ${finishedAgent.name}`,
          finishedAgent.title || 'Session completed cleanly.',
          finishedAgent.id
        );
      } else if (doneKanbanTitle) {
        playNotificationChime('success', alertVol);
        sayVoice('kanban_done', { task: doneKanbanTitle }, 11);
      } else if (delegatedAgent || delegationAdded) {
        playNotificationChime('start', alertVol);
        const ag = delegatedAgent ?? snapshot.agents[0];
        sayVoice('delegation', { agent: ag?.name, task: ag?.title || 'subtask delegation' }, ag?.id.charCodeAt(0) ?? 3);
      } else if (triggeredCronName) {
        playNotificationChime('start', alertVol);
        sayVoice('cron', { task: triggeredCronName }, 5);
      } else if (newKanbanTitle) {
        playNotificationChime('tool', alertVol);
        sayVoice('kanban_added', { task: newKanbanTitle }, 9);
      } else if (gatewayChanged) {
        playNotificationChime(snapshot.gateway.running ? 'start' : 'error', alertVol);
        sayVoice(snapshot.gateway.running ? 'gateway_online' : 'gateway_offline', {}, 1);
      } else if (startedAgent) {
        playNotificationChime('start', alertVol);
        sayVoice(
          'started',
          { agent: startedAgent.name, task: startedAgent.title || startedAgent.id },
          startedAgent.id.charCodeAt(0),
          { chatterCooldownMs: 6500 }
        );
      } else if (toolAgent) {
        playNotificationChime('tool', alertVol);
        sayVoice(
          'tool_use',
          {
            agent: toolAgent.name,
            task: toolAgent.title || toolAgent.id,
            tool: toolAgent.current_tool || 'tool',
          },
          toolAgent.id.charCodeAt(0),
          { chatterCooldownMs: 9500 }
        );
      } else if (thinkingAgent) {
        sayVoice(
          'thinking',
          { agent: thinkingAgent.name, task: thinkingAgent.title || thinkingAgent.id },
          thinkingAgent.id.charCodeAt(0),
          { chatterCooldownMs: 11000 }
        );
      }
      prevErrorCountRef.current = errCount;
    } else {
      prevErrorCountRef.current = snapshot.agents.filter((a) => a.has_error).length;
    }

    const nextMap = new Map<string, string>();
    const nextToolMap = new Map<string, string | null>();
    for (const ag of snapshot.agents) {
      nextMap.set(ag.id, ag.status);
      nextToolMap.set(ag.id, ag.current_tool);
    }
    prevStatusMapRef.current = nextMap;
    prevToolMapRef.current = nextToolMap;

    const nextCronMap = new Map<string, string | null>();
    for (const job of snapshot.cron_jobs) {
      nextCronMap.set(job.id, job.last_run_at);
    }
    prevCronRunMapRef.current = nextCronMap;

    const nextKanbanMap = new Map<string, string>();
    for (const task of snapshot.kanban_tasks) {
      nextKanbanMap.set(task.id, task.status);
    }
    prevKanbanMapRef.current = nextKanbanMap;

    prevDelegationCountRef.current = snapshot.delegations.length;
    prevGatewayRef.current = snapshot.gateway.running;
  }, [snapshot, soundEnabled, alertVol, sayVoice, sendDesktopNotification]);
}
