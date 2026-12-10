import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import * as THREE from 'three';
import { MessageSquare, Users } from 'lucide-react';
import { AgentNode, CameraPreset, LabSnapshot } from './types/hermes';
import { AgentRosterPanel } from './components/hud/AgentRosterPanel';
import { InspectorAndStreamPanel } from './components/hud/InspectorAndStreamPanel';
import { ChatLaunchRequest } from './components/hud/SessionChatPanel';
import { LaunchWorkModal } from './components/hud/LaunchWorkModal';
import { TerminalFocusModal } from './components/hud/TerminalFocusModal';
import { CommandPaletteModal } from './components/hud/CommandPaletteModal';
import { Minimap2D } from './components/hud/Minimap2D';
import { TopBar } from './components/hud/TopBar';
import { BottomBar } from './components/hud/BottomBar';
import { SettingsModal } from './components/hud/SettingsModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LabScene } from './components/three/LabScene';
import { UpdateDialog } from './components/hud/UpdateDialog';
import { SceneHealthOverlay } from './components/hud/SceneHealthOverlay';
import { getTranslations } from './utils/i18n';
import { dispatchOsNotification } from './utils/notifications';
import { checkForUpdate } from './utils/updater';
import {
  readDismissedUpdateVersion,
  shouldPromptUpdate,
  writeDismissedUpdateVersion,
  type AvailableUpdate,
} from './utils/updatePrompt';
import { useLabSettings } from './hooks/useLabSettings';
import { useVoiceAnnouncer } from './hooks/useVoiceAnnouncer';
import { useLiveTokenCounter } from './hooks/useLiveTokenCounter';
import {
  computeChannelVolume,
  playDataTransmission,
  playInteractionSfx,
  playNotificationChime,
  playTypingBurst,
  unlockAudioContext,
  updateAmbientHum,
} from './utils/soundEffects';
import {
  bridgeCandidates,
  describeBridgeBase,
  fetchBridgeSnapshot,
  isTauriEnv,
  probeBridge,
  resolveBridgeBase,
  resolveBridgeToken,
  startDemoFeed,
  subscribeBridge,
  type DataMode,
} from './utils/snapshotSource';

const EMPTY_SNAPSHOT: LabSnapshot = {
  hermes_home: 'Connecting to local Hermes...',
  hermes_found: false,
  gateway: {
    running: false,
    pid: null,
    version: null,
    active_agents: 0,
    updated_at: null,
    platforms: [],
  },
  agents: [],
  flows: [],
  processes: [],
  delegations: [],
  kanban_tasks: [],
  cron_jobs: [],
  projects: [],
  errors: [],
  events: [],
  stats: {
    total_sessions: 0,
    total_messages: 0,
    total_tool_calls: 0,
    total_input_tokens: 0,
    total_output_tokens: 0,
    total_cache_read_tokens: 0,
    total_api_calls: 0,
    today_tokens: 0,
    today_tool_calls: 0,
    in_flight_tokens: 0,
    model_breakdown: [],
  },
  collected_at: 0,
};

// The 3D scene is imported eagerly (see the import block): a lazy chunk
// silently stalled the WebView2 build (Suspense fallback forever, no error), so
// reliability wins over the ~85 kB the split saved.

export function App() {
  const { settings, setSettings } = useLabSettings();
  const [snapshot, setSnapshot] = useState<LabSnapshot>(EMPTY_SNAPSHOT);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(settings.cameraPreset);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'audio' | 'system'>('general');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<'roster' | 'inspector'>('roster');
  const [launchOpen, setLaunchOpen] = useState(false);
  const [terminalFocusAgentId, setTerminalFocusAgentId] = useState<string | null>(null);
  const [requestedTab, setRequestedTab] = useState<
    'inspector' | 'chat' | 'telemetry' | 'board' | 'tree' | 'stream' | 'procs' | null
  >(null);
  const [launchRequest, setLaunchRequest] = useState<ChatLaunchRequest | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<AvailableUpdate | null>(null);
  const [sceneReady, setSceneReady] = useState(false);

  // Dev-only probe so the update dialog can be inspected without a real
  // release: open the dev server with ?update=1.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!new URLSearchParams(window.location.search).has('update')) return;
    setPendingUpdate({
      status: 'available',
      version: '0.1.6',
      currentVersion: '0.1.5',
      notes: 'Fix: the 3D office now loads reliably on every launch\nNew: this update dialog appears as soon as a newer build is published',
      update: {} as AvailableUpdate['update'],
    });
  }, []);

  const captureFnRef = useRef<(() => Promise<Blob | null>) | null>(null);
  const livePositionsRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const prevStatusMapRef = useRef<Map<string, string>>(new Map());
  const prevToolMapRef = useRef<Map<string, string | null>>(new Map());
  const prevGatewayRef = useRef<boolean | null>(null);
  const prevCronRunMapRef = useRef<Map<string, string | null>>(new Map());
  const prevKanbanMapRef = useRef<Map<string, string>>(new Map());
  const prevDelegationCountRef = useRef<number>(0);
  const prevErrorCountRef = useRef<number>(0);

  const tauriAvailable = isTauriEnv();
  const isAndroidShell =
    tauriAvailable && typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  const desktopRuntime = tauriAvailable && !isAndroidShell;
  const tr = getTranslations(settings.language);
  const [dataMode, setDataMode] = useState<DataMode>(desktopRuntime ? 'tauri' : 'demo');
  const [feedStatus, setFeedStatus] = useState<'live' | 'polling' | 'lost' | 'demo'>(
    desktopRuntime ? 'live' : 'demo'
  );
  const [bridgeBase, setBridgeBase] = useState(() => resolveBridgeBase());
  const [bridgeInput, setBridgeInput] = useState(() => resolveBridgeBase());
  const [bridgeTokenInput, setBridgeTokenInput] = useState(() => resolveBridgeToken());
  const [desktopBridgeToken, setDesktopBridgeToken] = useState('');
  const [feedEpoch, setFeedEpoch] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1440 : window.innerWidth
  );
  const commandsAvailable = dataMode === 'tauri' || dataMode === 'bridge';
  const compactViewport = viewportWidth < 900;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  // Launch-time update probe: shows the update dialog when a newer build is
  // published (once per version — "Later" is remembered).
  useEffect(() => {
    if (!desktopRuntime) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      checkForUpdate()
        .then((result) => {
          if (cancelled) return;
          if (!shouldPromptUpdate(result, readDismissedUpdateVersion())) return;
          setPendingUpdate(result);
        })
        .catch(() => {
          // offline / updater endpoint unreachable — stay quiet on startup
        });
    }, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [desktopRuntime]);

  useEffect(() => {
    if (!desktopRuntime) return;

    let unlistenFn: (() => void) | undefined;
    invoke<LabSnapshot>('get_lab_snapshot', { maxDesks: settings.maxDesks })
      .then((snap) => setSnapshot(snap))
      .catch((err) => console.error('Failed to fetch initial lab snapshot:', err));

    listen<LabSnapshot>('lab-snapshot', (event) => {
      setSnapshot(event.payload);
    })
      .then((unlisten) => {
        unlistenFn = unlisten;
      })
      .catch((err) => console.error('Failed to listen lab-snapshot:', err));

    return () => {
      if (unlistenFn) unlistenFn();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktopRuntime]);

  // Browser preview / Android shell: read telemetry from the desktop bridge over Tailscale
  useEffect(() => {
    if (desktopRuntime) return;
    let disposed = false;
    let stop: (() => void) | undefined;

    const connect = async () => {
      let base = resolveBridgeBase();
      let reachable = await probeBridge(base);
      if (!reachable) {
        for (const candidate of bridgeCandidates()) {
          if (disposed) return;
          if (candidate === base) continue;
          if (await probeBridge(candidate)) {
            base = candidate;
            reachable = true;
            break;
          }
        }
      }
      if (disposed) return;
      setBridgeBase(base);
      if (reachable) {
        setDataMode('bridge');
        setFeedStatus('live');
        try {
          const initial = await fetchBridgeSnapshot(base);
          if (!disposed) setSnapshot(initial);
        } catch {
          // stream subscription retries
        }
        stop = subscribeBridge(
          base,
          (next) => {
            if (!disposed) setSnapshot(next);
          },
          (status) => {
            if (!disposed) setFeedStatus(status);
          }
        );
      } else {
        setDataMode('demo');
        setFeedStatus('demo');
        stop = startDemoFeed((next) => {
          if (!disposed) setSnapshot(next);
        });
      }
    };

    void connect();
    return () => {
      disposed = true;
      if (stop) stop();
    };
  }, [desktopRuntime, feedEpoch]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (window.innerWidth >= 900) return;
    setSettings((prev) => (prev.showHudPanels ? { ...prev, showHudPanels: false } : prev));
  }, [setSettings]);

  useEffect(() => {
    const unlock = () => unlockAudioContext();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const typingVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.typingSoundEnabled,
    settings.typingVolume
  );
  const dataFlowVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.dataFlowSoundEnabled,
    settings.dataFlowVolume
  );
  const alertVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.alertSoundEnabled,
    settings.alertVolume
  );
  const voiceVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.voiceEnabled,
    settings.voiceVolume
  );
  const ambientVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.ambientSoundEnabled,
    settings.ambientVolume
  );

  // Employee voice layer (installed voices + announce helper)
  const { availableVoices, sayVoice } = useVoiceAnnouncer(settings, setSettings, voiceVol);

  // Desktop bridge token for authenticated bridge calls
  useEffect(() => {
    if (!desktopRuntime) return;
    invoke<string>('get_bridge_token')
      .then((tok) => setDesktopBridgeToken(tok))
      .catch(() => {});
  }, [desktopRuntime]);

  const sendDesktopNotification = useCallback(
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
    [settings.desktopNotifications, setSettings]
  );

  const [clockHour, setClockHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockHour(new Date().getHours());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const effectiveTheme =
    settings.themeSchedule === 'auto_clock'
      ? clockHour >= 6 && clockHour < 18
        ? 'light'
        : 'dark'
      : settings.theme;

  useEffect(() => {
    updateAmbientHum(
      settings.soundEnabled && settings.ambientSoundEnabled,
      ambientVol,
      effectiveTheme,
      settings.weatherEffect
    );
  }, [
    settings.soundEnabled,
    settings.ambientSoundEnabled,
    ambientVol,
    effectiveTheme,
    settings.weatherEffect,
  ]);

  // Comprehensive Sound, Voice & OS Notification event tracker
  useEffect(() => {
    if (!snapshot.collected_at) return;
    const prevMap = prevStatusMapRef.current;
    const prevToolMap = prevToolMapRef.current;

    if (prevMap.size > 0 && settings.soundEnabled) {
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
  }, [snapshot, settings.soundEnabled, alertVol, sayVoice, sendDesktopNotification]);

  useEffect(() => {
    if (!desktopRuntime) return;
    invoke('set_max_desks', { maxDesks: settings.maxDesks }).catch(console.error);
  }, [desktopRuntime, settings.maxDesks]);

  const handleCameraPreset = useCallback((preset: Exclude<CameraPreset, 'focus'>) => {
    setCameraPreset(preset);
    setSettings((prev) => ({ ...prev, cameraPreset: preset }));
  }, [setSettings]);

  const setFullscreenMode = useCallback(
    async (next: boolean) => {
      setSettings((prev) => (prev.fullscreen === next ? prev : { ...prev, fullscreen: next }));
      try {
        if (tauriAvailable) {
          await getCurrentWindow().setFullscreen(next);
        } else if (next) {
          if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
          }
        } else if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch (err) {
        console.error('Failed to change fullscreen mode:', err);
      }
    },
    [tauriAvailable, setSettings]
  );

  const toggleFullscreen = useCallback(() => {
    void setFullscreenMode(!settings.fullscreen);
  }, [setFullscreenMode, settings.fullscreen]);

  useEffect(() => {
    if (tauriAvailable) {
      const appWindow = getCurrentWindow();
      if (settings.fullscreen) {
        appWindow
          .isFullscreen()
          .then((cur) => {
            if (!cur) return appWindow.setFullscreen(true);
            return undefined;
          })
          .catch(console.error);
      }

      let unlistenResize: (() => void) | undefined;
      appWindow
        .onResized(() => {
          appWindow
            .isFullscreen()
            .then((cur) => {
              setSettings((prev) => (prev.fullscreen === cur ? prev : { ...prev, fullscreen: cur }));
            })
            .catch(() => {});
        })
        .then((unlisten) => {
          unlistenResize = unlisten;
        })
        .catch(() => {});

      return () => {
        if (unlistenResize) unlistenResize();
      };
    }

    const onFullscreenChange = () => {
      const cur = Boolean(document.fullscreenElement);
      setSettings((prev) => (prev.fullscreen === cur ? prev : { ...prev, fullscreen: cur }));
    };
    onFullscreenChange();
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tauriAvailable]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (e.key === 'F11') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '1') handleCameraPreset('overview');
      else if (e.key === '2') handleCameraPreset('top');
      else if (e.key === '3') handleCameraPreset('core');
      else if (e.key === '4') handleCameraPreset('telemetry');
      else if (e.key === '5') handleCameraPreset('cron');
      else if (e.key.toLowerCase() === 't') {
        setSettings((prev) => ({
          ...prev,
          themeSchedule: 'manual',
          theme: effectiveTheme === 'dark' ? 'light' : 'dark',
        }));
      } else if (e.code === 'Space') {
        e.preventDefault();
        setSettings((prev) => ({ ...prev, autoRotate: !prev.autoRotate }));
      } else if (e.key.toLowerCase() === 'h') {
        setSettings((prev) => ({ ...prev, showHudPanels: !prev.showHudPanels }));
      } else if (e.key.toLowerCase() === 'm') {
        setSettings((prev) => ({ ...prev, showMinimap: !prev.showMinimap }));
      } else if (e.key === 'Escape') {
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (terminalFocusAgentId) {
          setTerminalFocusAgentId(null);
          return;
        }
        if (launchOpen) {
          setLaunchOpen(false);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        setSelectedAgentId(null);
        handleCameraPreset('overview');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleCameraPreset,
    toggleFullscreen,
    effectiveTheme,
    paletteOpen,
    settingsOpen,
    launchOpen,
    terminalFocusAgentId,
    setSettings,
  ]);

  const selectedAgent = useMemo(
    () => snapshot.agents.find((a) => a.id === selectedAgentId) ?? null,
    [snapshot.agents, selectedAgentId]
  );

  const terminalFocusAgent = useMemo(
    () => snapshot.agents.find((a) => a.id === terminalFocusAgentId) ?? null,
    [snapshot.agents, terminalFocusAgentId]
  );

  const activeCount = snapshot.agents.filter(
    (a) => a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
  ).length;

  const errorAgentCount = snapshot.agents.filter((a) => a.has_error).length;
  const systemTotalTokens =
    snapshot.stats.total_input_tokens +
    snapshot.stats.total_output_tokens +
    snapshot.stats.in_flight_tokens;

  const { displayValue: liveTokens, tokensPerSec, isFlowing } =
    useLiveTokenCounter(systemTotalTokens);

  useEffect(() => {
    if (typingVol <= 0.005 || activeCount === 0) return;
    const intervalMs = Math.max(190, 420 - activeCount * 35);
    const id = window.setInterval(() => {
      if (Math.random() < 0.72) {
        playTypingBurst(typingVol, 1 + Math.floor(Math.random() * 2));
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [typingVol, activeCount]);

  useEffect(() => {
    const hasActiveFlow = isFlowing || snapshot.flows.some((f) => f.active);
    if (dataFlowVol <= 0.005 || !hasActiveFlow) return;
    const id = window.setInterval(() => {
      if (Math.random() < 0.75) {
        playDataTransmission(dataFlowVol);
      }
    }, 1850);
    return () => window.clearInterval(id);
  }, [dataFlowVol, isFlowing, snapshot.flows]);

  const handleSelectAgent = useCallback(
    (id: string | null) => {
      setSelectedAgentId(id);
      if (id) {
        setCameraPreset('focus');
        if (compactViewport) {
          setMobileSheetTab('inspector');
        }
      }
    },
    [compactViewport]
  );

  const handleRefresh = useCallback(() => {
    if (desktopRuntime) {
      invoke<LabSnapshot>('get_lab_snapshot', { maxDesks: settings.maxDesks })
        .then((snap) => setSnapshot(snap))
        .catch(console.error);
      return;
    }
    if (dataMode === 'bridge') {
      fetchBridgeSnapshot(resolveBridgeBase())
        .then((snap) => setSnapshot(snap))
        .catch((err) => showToast(String(err)));
      return;
    }
    setSnapshot((prev) => ({ ...prev }));
  }, [desktopRuntime, dataMode, settings.maxDesks, showToast]);

  const handleCaptureScreenshot = useCallback(async () => {
    if (!captureFnRef.current) return;
    const blob = await captureFnRef.current();
    if (!blob) return;
    try {
      if (desktopRuntime) {
        const buf = await blob.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buf));
        const savedPath = await invoke<string>('save_lab_screenshot', { bytes });
        showToast(tr.screenshotSavedMsg(savedPath));
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hermes-office-3d-${Date.now()}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      showToast(String(err));
    }
  }, [desktopRuntime, showToast, tr]);

  // Stable callbacks to preserve React.memo across 400ms telemetry ticks
  const handleInspectTerminal = useCallback((id: string) => setTerminalFocusAgentId(id), []);
  const handleFocusTelemetry = useCallback(() => handleCameraPreset('telemetry'), [handleCameraPreset]);
  const handleFocusCron = useCallback(() => handleCameraPreset('cron'), [handleCameraPreset]);
  const handleFocusKanban = useCallback(() => handleCameraPreset('kanban'), [handleCameraPreset]);
  const handleFocusCore = useCallback(() => handleCameraPreset('core'), [handleCameraPreset]);
  const handleRegisterCapture = useCallback((fn: () => Promise<Blob | null>) => {
    captureFnRef.current = fn;
  }, []);
  const handleSceneReady = useCallback(() => setSceneReady(true), []);
  const handleClearSelection = useCallback(() => {
    setSelectedAgentId(null);
    handleCameraPreset('overview');
  }, [handleCameraPreset]);
  const handleConsumeRequestedTab = useCallback(() => setRequestedTab(null), []);
  const handleConsumeLaunchRequest = useCallback(() => setLaunchRequest(null), []);
  const handleOpenNewModal = useCallback(() => setLaunchOpen(true), []);
  const handleChangeMaxDesks = useCallback(
    (n: 8 | 12 | 20) => setSettings((prev) => ({ ...prev, maxDesks: n })),
    [setSettings]
  );
  const handleToggleHideIdle = useCallback(
    () => setSettings((prev) => ({ ...prev, hideIdle: !prev.hideIdle })),
    [setSettings]
  );
  const handleHideMinimap = useCallback(
    () => setSettings((prev) => ({ ...prev, showMinimap: false })),
    [setSettings]
  );
  const handleToggleAutoRotate = useCallback(
    () => setSettings((prev) => ({ ...prev, autoRotate: !prev.autoRotate })),
    [setSettings]
  );
  const handleToggleTheme = useCallback(
    () =>
      setSettings((prev) => ({
        ...prev,
        themeSchedule: 'manual',
        theme: effectiveTheme === 'dark' ? 'light' : 'dark',
      })),
    [effectiveTheme, setSettings]
  );
  const handleToggleLanguage = useCallback(
    () =>
      setSettings((prev) => ({
        ...prev,
        language: prev.language === 'en' ? 'vi' : 'en',
      })),
    [setSettings]
  );
  const handleToggleHud = useCallback(
    () => setSettings((prev) => ({ ...prev, showHudPanels: !prev.showHudPanels })),
    [setSettings]
  );
  const handleOpenPalette = useCallback(() => setPaletteOpen(true), []);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);

  const handleInteractBookshelf = useCallback(() => {
    setSettings((prev) => ({ ...prev, showHudPanels: true }));
    if (compactViewport) setMobileSheetTab('inspector');
    setRequestedTab('stream');
    showToast('Logs & Knowledge Inspector');
  }, [compactViewport, showToast, setSettings]);

  const handleInteractSfx = useCallback(
    (kind: 'click' | 'coffee' | 'restroom' | 'cat' | 'dog' | 'core') => {
      playInteractionSfx(kind, alertVol > 0.01 ? alertVol : settings.soundEnabled ? 0.55 : 0);
      if (kind === 'cat') sayVoice('pet_cat', {}, 2, { chatterCooldownMs: 5000 });
      else if (kind === 'dog') sayVoice('pet_dog', {}, 4, { chatterCooldownMs: 5000 });
      else if (kind === 'core') sayVoice('core', {}, 1, { chatterCooldownMs: 6000 });
      else if (kind === 'coffee') sayVoice('coffee', { agent: 'Lab Barista' }, 6, { chatterCooldownMs: 6000 });
      else if (kind === 'restroom') sayVoice('restroom', { agent: 'Team member' }, 7, { chatterCooldownMs: 6000 });
    },
    [alertVol, settings.soundEnabled, sayVoice]
  );

  const handleAgentBreak = useCallback(
    (kind: 'coffee' | 'restroom', ag: AgentNode) => {
      playInteractionSfx(kind, alertVol * 0.6);
      sayVoice(kind, { agent: ag.name }, ag.id.charCodeAt(0), { chatterCooldownMs: 12000 });
    },
    [alertVol, sayVoice]
  );

  const modeLabel = desktopRuntime
    ? snapshot.gateway.running
      ? tr.online
      : tr.offline
    : dataMode === 'bridge'
      ? feedStatus === 'polling'
        ? tr.bridgePoll
        : feedStatus === 'lost'
          ? tr.bridgeLost
          : tr.bridgeLive
      : 'DEMO DATA';

  const modeTitle = desktopRuntime
    ? `Live Hermes · ${snapshot.hermes_home}`
    : dataMode === 'bridge'
      ? `Telemetry bridge · ${describeBridgeBase(bridgeBase)}`
      : 'Simulated telemetry — no desktop bridge reachable';

  const sceneQuality =
    settings.graphicsQuality !== 'auto'
      ? settings.graphicsQuality
      : compactViewport && tauriAvailable
        ? 'lite'
        : 'high';

  const rosterNode = (
    <AgentRosterPanel
      agents={snapshot.agents}
      selectedAgentId={selectedAgentId}
      maxDesks={settings.maxDesks}
      hideIdle={settings.hideIdle}
      projectFilter={projectFilter}
      lang={settings.language}
      onChangeMaxDesks={handleChangeMaxDesks}
      onToggleHideIdle={handleToggleHideIdle}
      onChangeProjectFilter={setProjectFilter}
      onOpenNewModal={handleOpenNewModal}
      onSelectAgent={handleSelectAgent}
    />
  );

  const inspectorNode = (
    <InspectorAndStreamPanel
      selectedAgent={selectedAgent}
      agents={snapshot.agents}
      events={snapshot.events}
      errors={snapshot.errors}
      processes={snapshot.processes}
      kanbanTasks={snapshot.kanban_tasks}
      cronJobs={snapshot.cron_jobs}
      stats={snapshot.stats}
      hostMetrics={snapshot.host_metrics}
      delegations={snapshot.delegations}
      lang={settings.language}
      dataMode={dataMode}
      tokensPerSec={tokensPerSec}
      requestedTab={requestedTab}
      launchRequest={launchRequest}
      onConsumeRequestedTab={handleConsumeRequestedTab}
      onConsumeLaunchRequest={handleConsumeLaunchRequest}
      onClearSelection={handleClearSelection}
      onSelectAgent={handleSelectAgent}
      onFocusTelemetryBoard={handleFocusTelemetry}
      onFocusCronStation={handleFocusCron}
      onFocusKanbanBoard={handleFocusKanban}
      onRefresh={handleRefresh}
      onToast={showToast}
      commandsAvailable={commandsAvailable}
    />
  );

  return (
    <div
      className={`app-shell ${compactViewport ? 'compact' : ''}`}
      data-theme={effectiveTheme}
      data-mode={dataMode}
    >
      {/* Fullscreen 3D Lab Viewport */}
      <div className="canvas-layer">
        <ErrorBoundary language={settings.language} scope="3D scene">
          <LabScene
            snapshot={snapshot}
            theme={effectiveTheme}
            lang={settings.language}
            selectedAgentId={selectedAgentId}
            projectFilter={projectFilter}
            onSelectAgent={handleSelectAgent}
            onInspectTerminal={handleInspectTerminal}
            onFocusTelemetry={handleFocusTelemetry}
            onFocusCron={handleFocusCron}
            onFocusKanban={handleFocusKanban}
            onFocusCore={handleFocusCore}
            onInteractBookshelf={handleInteractBookshelf}
            onInteractSfx={handleInteractSfx}
            onAgentBreak={handleAgentBreak}
            onRegisterCapture={handleRegisterCapture}
            onSceneReady={handleSceneReady}
            showAllBubbles={settings.showAllBubbles && !compactViewport}
            showDrone={settings.showDrone}
            showPets={settings.showPets}
            followCam={settings.followCam}
            weather={settings.weatherEffect}
            livePositionsRef={livePositionsRef}
            autoRotate={settings.autoRotate}
            hideIdle={settings.hideIdle}
            cameraPreset={cameraPreset}
            quality={sceneQuality}
          />
        </ErrorBoundary>
        <SceneHealthOverlay tr={tr} sceneReady={sceneReady} />
      </div>
      <div className="hud-layer">
        <TopBar
          tr={tr}
          hermesHome={snapshot.hermes_home}
          desktopRuntime={desktopRuntime}
          dataMode={dataMode}
          gatewayRunning={snapshot.gateway.running}
          modeLabel={modeLabel}
          modeTitle={modeTitle}
          liveTokens={liveTokens}
          tokensPerSec={tokensPerSec}
          isFlowing={isFlowing}
          activeCount={activeCount}
          errorAgentCount={errorAgentCount}
          cameraPreset={cameraPreset}
          autoRotate={settings.autoRotate}
          effectiveTheme={effectiveTheme}
          language={settings.language}
          showHudPanels={settings.showHudPanels}
          paletteOpen={paletteOpen}
          settingsOpen={settingsOpen}
          onCameraPreset={handleCameraPreset}
          onToggleAutoRotate={handleToggleAutoRotate}
          onToggleTheme={handleToggleTheme}
          onToggleLanguage={handleToggleLanguage}
          onToggleHud={handleToggleHud}
          onOpenPalette={handleOpenPalette}
          onOpenSettings={handleOpenSettings}
        />

        {/* Side Panels (Desktop 2-Rail HUD vs Mobile Bottom Sheet) */}
        {settings.showHudPanels ? (
          compactViewport ? (
            <div className="middle-grid">
              <div className="mobile-sheet-tabs">
                <button
                  type="button"
                  className={`seg-btn ${mobileSheetTab === 'roster' ? 'active' : ''}`}
                  onClick={() => setMobileSheetTab('roster')}
                >
                  <Users size={12} /> {tr.mobileTabRoster} ({snapshot.agents.length})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${mobileSheetTab === 'inspector' ? 'active' : ''}`}
                  onClick={() => setMobileSheetTab('inspector')}
                >
                  <MessageSquare size={12} /> {tr.mobileTabInspector}
                </button>
              </div>
              <div className="mobile-sheet-body">
                {mobileSheetTab === 'roster' ? rosterNode : inspectorNode}
              </div>
            </div>
          ) : (
            <div className="middle-grid">
              <div className="left-rail">{rosterNode}</div>
              <div className="right-rail">{inspectorNode}</div>
            </div>
          )
        ) : (
          <div style={{ flex: 1 }} />
        )}

        <BottomBar
          tr={tr}
          agentCount={snapshot.agents.length}
          activeCount={activeCount}
          kanbanCount={snapshot.kanban_tasks.length}
          cronCount={snapshot.cron_jobs.length}
          totalToolCalls={snapshot.stats.total_tool_calls}
          liveTokens={liveTokens}
          inFlightTokens={snapshot.stats.in_flight_tokens}
          hostMetrics={snapshot.host_metrics}
        />
      </div>

      {settings.showMinimap && (
        <Minimap2D
          agents={snapshot.agents}
          selectedAgentId={selectedAgentId}
          livePositionsRef={livePositionsRef}
          hideIdle={settings.hideIdle}
          projectFilter={projectFilter}
          maxDesks={settings.maxDesks}
          theme={effectiveTheme}
          lang={settings.language}
          compact={compactViewport}
          showHudPanels={settings.showHudPanels}
          onSelectAgent={handleSelectAgent}
          onCameraPreset={handleCameraPreset}
          onHideMinimap={handleHideMinimap}
        />
      )}

      {toast && (
        <div
          className="glass-panel mono"
          style={{
            position: 'fixed',
            bottom: '56px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 80,
            padding: '8px 14px',
            fontSize: '11.5px',
            color: '#38bdf8',
          }}
        >
          {toast}
        </div>
      )}

      {pendingUpdate && (
        <UpdateDialog
          tr={tr}
          update={pendingUpdate}
          onDismiss={() => {
            writeDismissedUpdateVersion(pendingUpdate.version);
            setPendingUpdate(null);
          }}
          onToast={showToast}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          tr={tr}
          settings={settings}
          setSettings={setSettings}
          settingsTab={settingsTab}
          setSettingsTab={setSettingsTab}
          voices={availableVoices}
          typingVol={typingVol}
          dataFlowVol={dataFlowVol}
          alertVol={alertVol}
          voiceVol={voiceVol}
          desktopRuntime={desktopRuntime}
          dataMode={dataMode}
          hermesHome={snapshot.hermes_home}
          bridgeBase={bridgeBase}
          bridgeInput={bridgeInput}
          bridgeTokenInput={bridgeTokenInput}
          desktopBridgeToken={desktopBridgeToken}
          onChangeBridgeInput={setBridgeInput}
          onChangeBridgeTokenInput={setBridgeTokenInput}
          onChangeDesktopBridgeToken={setDesktopBridgeToken}
          onApplyBridge={() => {
            setBridgeBase(resolveBridgeBase());
            setFeedEpoch((prev) => prev + 1);
          }}
          onToggleFullscreen={toggleFullscreen}
          onCaptureScreenshot={() => void handleCaptureScreenshot()}
          onRefresh={handleRefresh}
          onToast={showToast}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {launchOpen && (
        <LaunchWorkModal
          projects={snapshot.projects}
          lang={settings.language}
          dataMode={dataMode}
          onClose={() => setLaunchOpen(false)}
          onCreatedSession={(prompt, model, cwd) => {
            setSelectedAgentId(null);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            if (compactViewport) setMobileSheetTab('inspector');
            setRequestedTab('chat');
            setLaunchRequest({ id: Date.now(), prompt, model, cwd });
          }}
          onCreatedKanbanTask={handleRefresh}
        />
      )}

      {paletteOpen && (
        <CommandPaletteModal
          agents={snapshot.agents}
          lang={settings.language}
          onClose={() => setPaletteOpen(false)}
          onSelectAgent={(id, openChat) => {
            handleSelectAgent(id);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            setRequestedTab(openChat ? 'chat' : 'inspector');
          }}
          onCameraPreset={handleCameraPreset}
          onOpenSettings={(tab) => {
            if (tab) setSettingsTab(tab);
            setSettingsOpen(true);
          }}
          onOpenNewModal={handleOpenNewModal}
          onToggleTheme={handleToggleTheme}
          onToggleHud={handleToggleHud}
          onToggleFullscreen={toggleFullscreen}
          onRefresh={handleRefresh}
        />
      )}

      {terminalFocusAgent && (
        <TerminalFocusModal
          agent={terminalFocusAgent}
          lang={settings.language}
          dataMode={dataMode}
          commandsAvailable={commandsAvailable}
          onRefresh={handleRefresh}
          onToast={showToast}
          onClose={() => setTerminalFocusAgentId(null)}
          onOpenChat={(agentId) => {
            setSelectedAgentId(agentId);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            if (compactViewport) setMobileSheetTab('inspector');
            setRequestedTab('chat');
          }}
        />
      )}
    </div>
  );
}

export default App;
