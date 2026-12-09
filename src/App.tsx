import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import * as THREE from 'three';
import {
  Activity,
  AlertTriangle,
  Bell,
  BellRing,
  Boxes,
  CalendarClock,
  Camera,
  Clock,
  CloudRain,
  Compass,
  Cpu,
  Eye,
  EyeOff,
  Gauge,
  Image as ImageIcon,
  Keyboard,
  Languages,
  Maximize2,
  MessageSquare,
  Mic,
  Minimize2,
  Moon,
  Navigation,
  PawPrint,
  Plane,
  Radio,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Server,
  Settings,
  Shield,
  Sliders,
  Sun,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CameraPreset, LabSnapshot } from './types/hermes';
import { LabScene } from './components/three/LabScene';
import { AgentRosterPanel } from './components/hud/AgentRosterPanel';
import { InspectorAndStreamPanel } from './components/hud/InspectorAndStreamPanel';
import { ChatLaunchRequest } from './components/hud/SessionChatPanel';
import { LaunchWorkModal } from './components/hud/LaunchWorkModal';
import { TerminalFocusModal } from './components/hud/TerminalFocusModal';
import { CommandPaletteModal } from './components/hud/CommandPaletteModal';
import { Minimap2D } from './components/hud/Minimap2D';
import { getTranslations } from './utils/i18n';
import { formatCompactTokens } from './utils/labLayout';
import {
  DEFAULT_LAB_SETTINGS,
  GraphicsQualitySetting,
  LabSettings,
  loadLabSettings,
  saveLabSettings,
} from './utils/settingsStorage';
import { useLiveTokenCounter } from './hooks/useLiveTokenCounter';
import {
  computeChannelVolume,
  EnglishVoiceOption,
  getAvailableEnglishVoices,
  playDataTransmission,
  playInteractionSfx,
  playNotificationChime,
  playTypingBurst,
  speakAgentAnnouncement,
  unlockAudioContext,
  updateAmbientHum,
} from './utils/soundEffects';
import { buildEnglishVoiceLine, VoiceContext, VoiceScenario } from './utils/voiceLines';
import {
  bridgeCandidates,
  describeBridgeBase,
  fetchBridgeSnapshot,
  isTauriEnv,
  persistBridgeBase,
  persistBridgeToken,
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

export function App() {
  const [settings, setSettings] = useState<LabSettings>(() => loadLabSettings());
  const [snapshot, setSnapshot] = useState<LabSnapshot>(EMPTY_SNAPSHOT);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(settings.cameraPreset);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'audio' | 'system'>('general');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<'roster' | 'inspector'>('roster');
  const [englishVoices, setEnglishVoices] = useState<EnglishVoiceOption[]>([]);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [terminalFocusAgentId, setTerminalFocusAgentId] = useState<string | null>(null);
  const [requestedTab, setRequestedTab] = useState<
    'inspector' | 'chat' | 'telemetry' | 'board' | 'tree' | 'stream' | 'procs' | null
  >(null);
  const [launchRequest, setLaunchRequest] = useState<ChatLaunchRequest | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const captureFnRef = useRef<(() => Promise<Blob | null>) | null>(null);
  const livePositionsRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const prevStatusMapRef = useRef<Map<string, string>>(new Map());
  const prevToolMapRef = useRef<Map<string, string | null>>(new Map());
  const prevGatewayRef = useRef<boolean | null>(null);
  const prevCronRunMapRef = useRef<Map<string, string | null>>(new Map());
  const prevKanbanMapRef = useRef<Map<string, string>>(new Map());
  const prevDelegationCountRef = useRef<number>(0);
  const prevErrorCountRef = useRef<number>(0);
  const lastChatterAtRef = useRef<number>(0);

  const tauriAvailable = isTauriEnv();
  // The Android shell has the Tauri runtime but no local Hermes home: it is a
  // read-only client that reads the desktop bridge over Tailscale instead.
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
  // Commands work locally in Desktop Tauri AND remotely via Tailscale Bridge!
  const commandsAvailable = dataMode === 'tauri' || dataMode === 'bridge';
  const compactViewport = viewportWidth < 900;

  useEffect(() => {
    saveLabSettings(settings);
  }, [settings]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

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
  }, [desktopRuntime]);

  // Browser preview / Android shell: read telemetry from the desktop bridge over
  // Tailscale when it answers, otherwise keep the lab alive with simulated data.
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
          // the stream/subscription below retries on its own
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

  // Phones and narrow windows start on the 3D view; the HUD is one tap away.
  useEffect(() => {
    if (window.innerWidth >= 900) return;
    setSettings((prev) => (prev.showHudPanels ? { ...prev, showHudPanels: false } : prev));
  }, []);

  // Unlock Web Audio on first user interaction (browser & Android WebView)
  useEffect(() => {
    const unlock = () => unlockAudioContext();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Effective normalized channel volumes (0..1)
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

  // Load available OS English TTS voices & desktop bridge security token
  useEffect(() => {
    const syncVoices = () => setEnglishVoices(getAvailableEnglishVoices());
    syncVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    }
    if (desktopRuntime) {
      invoke<string>('get_bridge_token')
        .then((tok) => setDesktopBridgeToken(tok))
        .catch(() => {});
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
      }
    };
  }, [desktopRuntime]);

  const sendDesktopNotification = useCallback(
    (title: string, body: string, tagAgentId?: string) => {
      if (!settings.desktopNotifications || typeof window === 'undefined' || !('Notification' in window)) {
        return;
      }
      if (Notification.permission !== 'granted') return;
      // Show notification when window is backgrounded/minimized or on errors
      if (!document.hidden && !title.startsWith('Error')) return;
      try {
        const note = new Notification(title, { body });
        note.onclick = () => {
          window.focus();
          if (tagAgentId) {
            setSelectedAgentId(tagAgentId);
            setRequestedTab('chat');
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
          }
        };
      } catch {
        // Ignore restricted WebView notification environments
      }
    },
    [settings.desktopNotifications]
  );

  const IMPORTANT_SCENARIOS = useMemo(
    () =>
      new Set<VoiceScenario>([
        'completed',
        'error',
        'delegation',
        'cron',
        'kanban_done',
        'gateway_online',
        'gateway_offline',
        'sample',
      ]),
    []
  );

  const sayVoice = useCallback(
    (
      scenario: VoiceScenario,
      ctx: VoiceContext = {},
      seed = 0,
      options: { urgent?: boolean; chatterCooldownMs?: number } = {}
    ) => {
      if (voiceVol <= 0.01) return;
      if (
        settings.voiceFilter === 'important' &&
        !IMPORTANT_SCENARIOS.has(scenario)
      ) {
        return;
      }
      const now = performance.now();
      const cooldown = options.chatterCooldownMs ?? 0;
      if (!options.urgent && cooldown > 0 && now - lastChatterAtRef.current < cooldown) {
        return;
      }
      if (cooldown > 0) {
        lastChatterAtRef.current = now;
      }
      const line = buildEnglishVoiceLine(scenario, ctx);
      speakAgentAnnouncement(line, voiceVol, seed, {
        urgent: options.urgent,
        minIntervalMs: options.urgent ? 0 : 2600,
        voiceURI: settings.voiceURI,
        voiceRate: settings.voiceRate,
      });
    },
    [voiceVol, settings.voiceFilter, settings.voiceURI, settings.voiceRate, IMPORTANT_SCENARIOS]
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

  // Sync Day/Night Lab Ambience & Rain smoothly with audio settings & effective theme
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

  // Comprehensive Sound & Diverse English Voice announcements across all live events
  useEffect(() => {
    if (!snapshot.collected_at) return;
    const prevMap = prevStatusMapRef.current;
    const prevToolMap = prevToolMapRef.current;

    if (prevMap.size > 0 && settings.soundEnabled) {
      let finishedAgent: (typeof snapshot.agents)[number] | null = null;
      let startedAgent: (typeof snapshot.agents)[number] | null = null;
      let delegatedAgent: (typeof snapshot.agents)[number] | null = null;
      let toolAgent: (typeof snapshot.agents)[number] | null = null;
      let thinkingAgent: (typeof snapshot.agents)[number] | null = null;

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
          } else if (!oldStatus || oldStatus === 'idle' || oldStatus === 'completed') {
            if (ag.status === 'thinking' && oldStatus === 'idle') {
              thinkingAgent = ag;
            } else {
              startedAgent = ag;
            }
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

      // Cron & Kanban & Delegation & Gateway changes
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
          if (!oldK) {
            newKanbanTitle = task.title;
          } else if (oldK !== 'done' && task.status === 'done') {
            doneKanbanTitle = task.title;
          }
        }
      }

      const gatewayChanged =
        prevGatewayRef.current !== null && prevGatewayRef.current !== snapshot.gateway.running;
      const delegationAdded =
        prevDelegationCountRef.current > 0 &&
        snapshot.delegations.length > prevDelegationCountRef.current;

      // Prioritized audio + diverse English speech dispatch
      if (errCount > prevErrorCountRef.current) {
        playNotificationChime('error', alertVol);
        const errAg = erroredAgents[0];
        if (errAg) {
          sayVoice(
            'error',
            { agent: errAg.name, task: errAg.title || errAg.id },
            errAg.id.charCodeAt(0)
          );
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
        sayVoice(
          'delegation',
          { agent: ag?.name, task: ag?.title || 'subtask delegation' },
          ag?.id.charCodeAt(0) ?? 3
        );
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
  }, []);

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
    [tauriAvailable]
  );

  const toggleFullscreen = useCallback(() => {
    void setFullscreenMode(!settings.fullscreen);
  }, [setFullscreenMode, settings.fullscreen]);

  // Restore saved Tauri fullscreen state on mount & stay synced with OS/browser window state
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
  }, [handleCameraPreset, toggleFullscreen, effectiveTheme, paletteOpen, settingsOpen, launchOpen, terminalFocusAgentId]);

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

  // Live Mechanical Keyboard SFX loop while active agents are working/typing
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

  // Live Data Transmission pulse SFX loop when flows or tokens are actively streaming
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

  const handleSelectAgent = (id: string | null) => {
    setSelectedAgentId(id);
    if (id) {
      setCameraPreset('focus');
      if (compactViewport) {
        setMobileSheetTab('inspector');
      }
    }
  };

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
    // Demo feed refreshes itself every 1.5s; force one frame now.
    setSnapshot((prev) => ({ ...prev }));
  }, [desktopRuntime, dataMode, settings.maxDesks, showToast]);

  const handleCaptureScreenshot = async () => {
    if (!captureFnRef.current) return;
    const blob = await captureFnRef.current();
    if (!blob) return;
    try {
      if (tauriAvailable) {
        const buf = await blob.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buf));
        const savedPath = await invoke<string>('save_lab_screenshot', { bytes });
        showToast(tr.screenshotSavedMsg(savedPath));
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hermes-lab-${Date.now()}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      showToast(String(err));
    }
  };

  const modeLabel = desktopRuntime
    ? snapshot.gateway.running
      ? tr.online
      : tr.offline
    : dataMode === 'bridge'
      ? feedStatus === 'polling'
        ? 'BRIDGE · POLL'
        : feedStatus === 'lost'
          ? 'BRIDGE · LOST'
          : 'BRIDGE LIVE'
      : 'DEMO DATA';

  const modeTitle = desktopRuntime
    ? `Live Hermes · ${snapshot.hermes_home}`
    : dataMode === 'bridge'
      ? `Telemetry bridge · ${describeBridgeBase(bridgeBase)}`
      : 'Simulated telemetry — no desktop bridge reachable';

  return (
    <div
      className={`app-shell ${compactViewport ? 'compact' : ''}`}
      data-theme={effectiveTheme}
      data-mode={dataMode}
    >
      {/* Fullscreen 3D Lab Viewport */}
      <div className="canvas-layer">
        <LabScene
          snapshot={snapshot}
          theme={effectiveTheme}
          lang={settings.language}
          selectedAgentId={selectedAgentId}
          projectFilter={projectFilter}
          onSelectAgent={handleSelectAgent}
          onInspectTerminal={(id) => setTerminalFocusAgentId(id)}
          onFocusTelemetry={() => handleCameraPreset('telemetry')}
          onFocusCron={() => handleCameraPreset('cron')}
          onFocusKanban={() => handleCameraPreset('kanban')}
          onFocusCore={() => handleCameraPreset('core')}
          onInteractBookshelf={() => {
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            if (compactViewport) setMobileSheetTab('inspector');
            setRequestedTab('stream');
            showToast('Logs & Knowledge Inspector');
          }}
          onInteractSfx={(kind) => {
            playInteractionSfx(kind, alertVol > 0.01 ? alertVol : settings.soundEnabled ? 0.55 : 0);
            if (kind === 'cat') sayVoice('pet_cat', {}, 2, { chatterCooldownMs: 5000 });
            else if (kind === 'dog') sayVoice('pet_dog', {}, 4, { chatterCooldownMs: 5000 });
            else if (kind === 'core') sayVoice('core', {}, 1, { chatterCooldownMs: 6000 });
            else if (kind === 'coffee') sayVoice('coffee', { agent: 'Lab Barista' }, 6, { chatterCooldownMs: 6000 });
            else if (kind === 'restroom') sayVoice('restroom', { agent: 'Team member' }, 7, { chatterCooldownMs: 6000 });
          }}
          onAgentBreak={(kind, ag) => {
            playInteractionSfx(kind, alertVol * 0.6);
            sayVoice(
              kind,
              { agent: ag.name },
              ag.id.charCodeAt(0),
              { chatterCooldownMs: 12000 }
            );
          }}
          onRegisterCapture={(fn) => {
            captureFnRef.current = fn;
          }}
          showAllBubbles={settings.showAllBubbles && !compactViewport}
          showDrone={settings.showDrone}
          showPets={settings.showPets}
          followCam={settings.followCam}
          weather={settings.weatherEffect}
          livePositionsRef={livePositionsRef}
          autoRotate={settings.autoRotate}
          hideIdle={settings.hideIdle}
          cameraPreset={cameraPreset}
          quality={
            settings.graphicsQuality !== 'auto'
              ? settings.graphicsQuality
              : compactViewport && tauriAvailable
                ? 'lite'
                : 'high'
          }
        />
      </div>

      {/* Glassmorphic Telemetry HUD */}
      <div className="hud-layer">
        {/* Compact Single-Row Top Bar */}
        <div className="glass-panel top-bar">
          <div className="brand-group">
            <div className="brand-badge" title={snapshot.hermes_home}>
              <Boxes size={15} />
            </div>
            <span className="brand-title">HERMES LABS</span>

            <span
              className="pill"
              title={`${modeTitle}`}
              style={{
                color: !desktopRuntime
                  ? dataMode === 'bridge'
                    ? '#0ea5e9'
                    : '#f59e0b'
                  : snapshot.gateway.running
                    ? '#10b981'
                    : '#64748b',
                borderColor: !desktopRuntime
                  ? dataMode === 'bridge'
                    ? 'rgba(14, 165, 233, 0.45)'
                    : 'rgba(245, 158, 11, 0.45)'
                  : snapshot.gateway.running
                    ? 'rgba(16, 185, 129, 0.35)'
                    : 'var(--panel-border)',
              }}
            >
              <span
                className={`status-dot ${snapshot.gateway.running && desktopRuntime ? 'pulse' : ''}`}
                style={{
                  background: !desktopRuntime
                    ? dataMode === 'bridge'
                      ? '#0ea5e9'
                      : '#f59e0b'
                    : snapshot.gateway.running
                      ? '#10b981'
                      : '#64748b',
                }}
              />
              {modeLabel}
            </span>

            <button
              type="button"
              className="pill mono"
              style={{
                cursor: 'pointer',
                color: '#0ea5e9',
                borderColor:
                  isFlowing || activeCount > 0
                    ? 'rgba(14, 165, 233, 0.65)'
                    : 'rgba(14,165,233,0.35)',
              }}
              onClick={() => handleCameraPreset('telemetry')}
              title={tr.tipTokensPill}
            >
              {(isFlowing || activeCount > 0) && (
                <span
                  className="status-dot pulse"
                  style={{ background: '#38bdf8' }}
                />
              )}
              <Cpu size={11} />
              <span>{liveTokens.toLocaleString('en-US')}</span>
              {tokensPerSec > 0 && (
                <span style={{ color: '#10b981', fontSize: '10px' }}>
                  +{tokensPerSec}/s
                </span>
              )}
            </button>

            {errorAgentCount > 0 && (
              <span
                className="pill"
                style={{ color: '#ef4444', borderColor: 'rgba(239,68,68,0.4)' }}
              >
                <AlertTriangle size={11} />
                {tr.errorsCount(errorAgentCount)}
              </span>
            )}
          </div>

          <div className="hud-actions">
            {/* Segmented Camera Views */}
            <div className="segmented-group">
              <button
                type="button"
                className={`seg-btn ${cameraPreset === 'overview' ? 'active' : ''}`}
                onClick={() => handleCameraPreset('overview')}
                title="1"
              >
                <Camera size={12} /> {tr.camOverview}
              </button>
              <button
                type="button"
                className={`seg-btn ${cameraPreset === 'top' ? 'active' : ''}`}
                onClick={() => handleCameraPreset('top')}
                title="2"
              >
                {tr.camTop}
              </button>
              <button
                type="button"
                className={`seg-btn ${cameraPreset === 'core' ? 'active' : ''}`}
                onClick={() => handleCameraPreset('core')}
                title="3"
              >
                <Server size={12} /> {tr.camCore}
              </button>
              <button
                type="button"
                className={`seg-btn ${cameraPreset === 'telemetry' ? 'active' : ''}`}
                onClick={() => handleCameraPreset('telemetry')}
                title="4"
              >
                <Cpu size={12} /> {tr.camTokens}
              </button>
              <button
                type="button"
                className={`seg-btn ${cameraPreset === 'cron' ? 'active' : ''}`}
                onClick={() => handleCameraPreset('cron')}
                title="5"
              >
                <CalendarClock size={12} /> {tr.camCron}
              </button>
            </div>

            <div className="toolbar-sep" />

            <button
              type="button"
              className={`icon-btn ${settings.autoRotate ? 'active' : ''}`}
              onClick={() =>
                setSettings((prev) => ({ ...prev, autoRotate: !prev.autoRotate }))
              }
              title={tr.tipAutoRotate}
            >
              <RotateCw size={13} />
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  themeSchedule: 'manual',
                  theme: effectiveTheme === 'dark' ? 'light' : 'dark',
                }))
              }
              title={effectiveTheme === 'dark' ? tr.tipThemeLight : tr.tipThemeDark}
            >
              {effectiveTheme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
            </button>

            <button
              type="button"
              className="icon-btn mono"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  language: prev.language === 'en' ? 'vi' : 'en',
                }))
              }
              title={tr.tipLanguage}
            >
              <Languages size={12} />
              {settings.language.toUpperCase()}
            </button>

            <button
              type="button"
              className={`icon-btn ${!settings.showHudPanels ? 'active' : ''}`}
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  showHudPanels: !prev.showHudPanels,
                }))
              }
              title={tr.tipToggleHud}
            >
              {settings.showHudPanels ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>

            <button
              type="button"
              className={`icon-btn ${paletteOpen ? 'active' : ''}`}
              onClick={() => setPaletteOpen(true)}
              title="Command Palette (Ctrl+K)"
            >
              <Search size={13} />
            </button>

            <button
              type="button"
              className={`icon-btn ${settingsOpen ? 'active' : ''}`}
              onClick={() => setSettingsOpen(true)}
              title={tr.tipSettings}
            >
              <Settings size={13} />
            </button>
          </div>
        </div>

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
                {mobileSheetTab === 'roster' ? (
                  <AgentRosterPanel
                    agents={snapshot.agents}
                    selectedAgentId={selectedAgentId}
                    maxDesks={settings.maxDesks}
                    hideIdle={settings.hideIdle}
                    projectFilter={projectFilter}
                    lang={settings.language}
                    onChangeMaxDesks={(n) =>
                      setSettings((prev) => ({ ...prev, maxDesks: n }))
                    }
                    onToggleHideIdle={() =>
                      setSettings((prev) => ({ ...prev, hideIdle: !prev.hideIdle }))
                    }
                    onChangeProjectFilter={setProjectFilter}
                    onOpenNewModal={() => setLaunchOpen(true)}
                    onSelectAgent={(id) => handleSelectAgent(id)}
                  />
                ) : (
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
                    onConsumeRequestedTab={() => setRequestedTab(null)}
                    onConsumeLaunchRequest={() => setLaunchRequest(null)}
                    onClearSelection={() => {
                      setSelectedAgentId(null);
                      handleCameraPreset('overview');
                    }}
                    onSelectAgent={(id) => handleSelectAgent(id)}
                    onFocusTelemetryBoard={() => handleCameraPreset('telemetry')}
                    onFocusCronStation={() => handleCameraPreset('cron')}
                    onFocusKanbanBoard={() => handleCameraPreset('kanban')}
                    onRefresh={handleRefresh}
                    onToast={showToast}
                    commandsAvailable={commandsAvailable}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="middle-grid">
              <div className="left-rail">
                <AgentRosterPanel
                  agents={snapshot.agents}
                  selectedAgentId={selectedAgentId}
                  maxDesks={settings.maxDesks}
                  hideIdle={settings.hideIdle}
                  projectFilter={projectFilter}
                  lang={settings.language}
                  onChangeMaxDesks={(n) =>
                    setSettings((prev) => ({ ...prev, maxDesks: n }))
                  }
                  onToggleHideIdle={() =>
                    setSettings((prev) => ({ ...prev, hideIdle: !prev.hideIdle }))
                  }
                  onChangeProjectFilter={setProjectFilter}
                  onOpenNewModal={() => setLaunchOpen(true)}
                  onSelectAgent={(id) => handleSelectAgent(id)}
                />
              </div>

              <div className="right-rail">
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
                  onConsumeRequestedTab={() => setRequestedTab(null)}
                  onConsumeLaunchRequest={() => setLaunchRequest(null)}
                  onClearSelection={() => {
                    setSelectedAgentId(null);
                    handleCameraPreset('overview');
                  }}
                  onSelectAgent={(id) => handleSelectAgent(id)}
                  onFocusTelemetryBoard={() => handleCameraPreset('telemetry')}
                  onFocusCronStation={() => handleCameraPreset('cron')}
                  onFocusKanbanBoard={() => handleCameraPreset('kanban')}
                  onRefresh={handleRefresh}
                  onToast={showToast}
                  commandsAvailable={commandsAvailable}
                />
              </div>
            </div>
          )
        ) : (
          <div style={{ flex: 1 }} />
        )}

        {/* Bottom Telemetry Summary Bar */}
        <div className="glass-panel bottom-bar">
          <div className="stats-row">
            <span className="stat-item">
              {tr.statAgents}: <strong>{snapshot.agents.length}</strong>
            </span>
            <span className="stat-item">
              {tr.statActive}: <strong style={{ color: '#0ea5e9' }}>{activeCount}</strong>
            </span>
            <span className="stat-item">
              {tr.statKanban}: <strong style={{ color: '#818cf8' }}>{snapshot.kanban_tasks.length}</strong>
            </span>
            <span className="stat-item">
              {tr.statCron}: <strong style={{ color: '#10b981' }}>{snapshot.cron_jobs.length}</strong>
            </span>
            <span className="stat-item">
              {tr.statTools}:{' '}
              <strong style={{ color: '#f59e0b' }}>
                {snapshot.stats.total_tool_calls.toLocaleString('en-US')}
              </strong>
            </span>
            <span className="stat-item">
              {tr.statTotalTokens}:{' '}
              <strong className="mono">{liveTokens.toLocaleString('en-US')}</strong>
              {snapshot.stats.in_flight_tokens > 0 && (
                <span className="mono" style={{ color: '#10b981', marginLeft: '5px' }}>
                  (+{formatCompactTokens(snapshot.stats.in_flight_tokens)} live)
                </span>
              )}
            </span>
            {snapshot.host_metrics && snapshot.host_metrics.mem_total_mb > 0 && (
              <span className="stat-item mono" style={{ color: snapshot.host_metrics.cpu_percent > 85 ? '#ef4444' : '#38bdf8' }}>
                CPU {snapshot.host_metrics.cpu_percent.toFixed(0)}% · RAM {snapshot.host_metrics.mem_percent.toFixed(0)}%
              </span>
            )}
          </div>

          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            {tr.shortcutsHint}
          </div>
        </div>
      </div>

      {/* Toast Notice */}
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
          onSelectAgent={(id) => handleSelectAgent(id)}
          onCameraPreset={(p) => handleCameraPreset(p)}
          onHideMinimap={() =>
            setSettings((prev) => ({ ...prev, showMinimap: false }))
          }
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

      {/* Centered Tabbed Settings Modal Dialog */}
      {settingsOpen && (
        <div
          className="dialog-backdrop"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="dialog-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dialog-header">
              <div className="settings-title">
                <Settings size={15} color="#0ea5e9" />
                {tr.settingsTitle}
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSettingsOpen(false)}
                title="Esc"
              >
                <X size={13} />
              </button>
            </div>

            {/* Settings Modal Tabs */}
            <div className="dialog-tabs">
              <button
                type="button"
                className={`dialog-tab-btn ${settingsTab === 'general' ? 'active' : ''}`}
                onClick={() => setSettingsTab('general')}
              >
                <Sliders size={13} /> {tr.tabSettingsGeneral}
              </button>
              <button
                type="button"
                className={`dialog-tab-btn ${settingsTab === 'audio' ? 'active' : ''}`}
                onClick={() => setSettingsTab('audio')}
              >
                <Volume2 size={13} /> {tr.tabSettingsAudio}
              </button>
              <button
                type="button"
                className={`dialog-tab-btn ${settingsTab === 'system' ? 'active' : ''}`}
                onClick={() => setSettingsTab('system')}
              >
                <Server size={13} /> {tr.tabSettingsSystem}
              </button>
            </div>

            {settingsTab === 'general' && (
              <>
                <button
                  type="button"
                  className="setting-row"
                  onClick={() =>
                    setSettings((prev) => ({ ...prev, showDrone: !prev.showDrone }))
                  }
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Plane size={14} color="#38bdf8" /> {tr.settingDrone}
                  </span>
                  <span className={`toggle-pill ${settings.showDrone ? 'on' : ''}`} />
                </button>

                <button
                  type="button"
                  className="setting-row"
                  onClick={() =>
                    setSettings((prev) => ({
                      ...prev,
                      showAllBubbles: !prev.showAllBubbles,
                    }))
                  }
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <MessageSquare size={14} color="#818cf8" /> {tr.settingBubbles}
                  </span>
                  <span className={`toggle-pill ${settings.showAllBubbles ? 'on' : ''}`} />
                </button>

                <button
                  type="button"
                  className="setting-row"
                  onClick={() =>
                    setSettings((prev) => ({ ...prev, showPets: !prev.showPets }))
                  }
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <PawPrint size={14} color="#f59e0b" /> {tr.settingPets}
                  </span>
                  <span className={`toggle-pill ${settings.showPets ? 'on' : ''}`} />
                </button>

                <button
                  type="button"
                  className="setting-row"
                  onClick={() =>
                    setSettings((prev) => ({ ...prev, showMinimap: !prev.showMinimap }))
                  }
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Compass size={14} color="#38bdf8" /> {tr.settingMinimap}
                  </span>
                  <span className={`toggle-pill ${settings.showMinimap ? 'on' : ''}`} />
                </button>

                <button
                  type="button"
                  className="setting-row"
                  onClick={() =>
                    setSettings((prev) => ({ ...prev, hideIdle: !prev.hideIdle }))
                  }
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <EyeOff size={14} color="#94a3b8" /> {tr.settingHideIdle}
                  </span>
                  <span className={`toggle-pill ${settings.hideIdle ? 'on' : ''}`} />
                </button>

                <button
                  type="button"
                  className="setting-row"
                  onClick={() =>
                    setSettings((prev) => ({ ...prev, followCam: !prev.followCam }))
                  }
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Navigation size={14} color="#10b981" /> {tr.settingFollowCam}
                  </span>
                  <span className={`toggle-pill ${settings.followCam ? 'on' : ''}`} />
                </button>

                <button
                  type="button"
                  className="setting-row"
                  onClick={async () => {
                    const next = !settings.desktopNotifications;
                    if (
                      next &&
                      typeof window !== 'undefined' &&
                      'Notification' in window &&
                      Notification.permission === 'default'
                    ) {
                      try {
                        await Notification.requestPermission();
                      } catch {
                        // Ignore
                      }
                    }
                    setSettings((prev) => ({ ...prev, desktopNotifications: next }));
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <BellRing size={14} color="#f59e0b" /> {tr.settingNotifications}
                  </span>
                  <span className={`toggle-pill ${settings.desktopNotifications ? 'on' : ''}`} />
                </button>

                <button
                  type="button"
                  className="setting-row"
                  onClick={toggleFullscreen}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {settings.fullscreen ? (
                      <Minimize2 size={14} color="#38bdf8" />
                    ) : (
                      <Maximize2 size={14} color="#38bdf8" />
                    )}{' '}
                    {tr.settingFullscreen}
                  </span>
                  <span className={`toggle-pill ${settings.fullscreen ? 'on' : ''}`} />
                </button>

                <div className="setting-row" style={{ cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Clock size={14} color="#38bdf8" /> {tr.settingThemeSchedule}
                  </span>
                  <div className="segmented-group">
                    <button
                      type="button"
                      className={`seg-btn ${settings.themeSchedule === 'manual' ? 'active' : ''}`}
                      style={{ padding: '3px 8px', fontSize: '10.5px' }}
                      onClick={() =>
                        setSettings((prev) => ({ ...prev, themeSchedule: 'manual' }))
                      }
                    >
                      {tr.scheduleManual}
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${settings.themeSchedule === 'auto_clock' ? 'active' : ''}`}
                      style={{ padding: '3px 8px', fontSize: '10.5px' }}
                      onClick={() =>
                        setSettings((prev) => ({ ...prev, themeSchedule: 'auto_clock' }))
                      }
                    >
                      {tr.scheduleAutoClock}
                    </button>
                  </div>
                </div>

                <div className="setting-row" style={{ cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <CloudRain size={14} color="#38bdf8" /> {tr.settingWeather}
                  </span>
                  <div className="segmented-group">
                    <button
                      type="button"
                      className={`seg-btn ${settings.weatherEffect === 'clear' ? 'active' : ''}`}
                      style={{ padding: '3px 8px', fontSize: '10.5px' }}
                      onClick={() =>
                        setSettings((prev) => ({ ...prev, weatherEffect: 'clear' }))
                      }
                    >
                      {tr.weatherClear}
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${settings.weatherEffect === 'rain' ? 'active' : ''}`}
                      style={{ padding: '3px 8px', fontSize: '10.5px' }}
                      onClick={() =>
                        setSettings((prev) => ({ ...prev, weatherEffect: 'rain' }))
                      }
                    >
                      {tr.weatherRain}
                    </button>
                  </div>
                </div>

                <div className="setting-row" style={{ cursor: 'default' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Gauge size={14} color="#818cf8" /> {tr.settingGraphicsQuality}
                  </span>
                  <div className="segmented-group">
                    {(
                      [
                        ['auto', tr.qualityAuto],
                        ['high', tr.qualityHigh],
                        ['balanced', tr.qualityBalanced],
                        ['lite', tr.qualityLite],
                      ] as [GraphicsQualitySetting, string][]
                    ).map(([qKey, qLabel]) => (
                      <button
                        key={qKey}
                        type="button"
                        className={`seg-btn ${settings.graphicsQuality === qKey ? 'active' : ''}`}
                        style={{ padding: '3px 7px', fontSize: '10.5px' }}
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, graphicsQuality: qKey }))
                        }
                      >
                        {qLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-row" style={{ cursor: 'default' }}>
                  <span>{tr.settingMaxDesks}</span>
                  <div className="segmented-group">
                    {([8, 12, 20] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`seg-btn mono ${settings.maxDesks === n ? 'active' : ''}`}
                        style={{ padding: '3px 9px', fontSize: '11.5px' }}
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, maxDesks: n }))
                        }
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {settingsTab === 'audio' && (
              <>
                <div className="audio-card">
                  <div
                    className="audio-card-head"
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
                    }
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                      {settings.soundEnabled ? (
                        <Volume2 size={14} color="#10b981" />
                      ) : (
                        <VolumeX size={14} color="#94a3b8" />
                      )}
                      {tr.settingSoundMaster}
                    </span>
                    <span className={`toggle-pill ${settings.soundEnabled ? 'on' : ''}`} />
                  </div>
                  <div className="volume-row">
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {tr.settingMasterVolume}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings.masterVolume}
                      disabled={!settings.soundEnabled}
                      className="volume-slider"
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          masterVolume: Number(e.target.value),
                        }))
                      }
                    />
                    <span className="volume-val mono">{settings.masterVolume}%</span>
                  </div>
                </div>

                {(
                  [
                    {
                      enabledKey: 'typingSoundEnabled',
                      volKey: 'typingVolume',
                      label: tr.settingTypingSound,
                      icon: <Keyboard size={14} color="#38bdf8" />,
                    },
                    {
                      enabledKey: 'dataFlowSoundEnabled',
                      volKey: 'dataFlowVolume',
                      label: tr.settingDataFlowSound,
                      icon: <Radio size={14} color="#818cf8" />,
                    },
                    {
                      enabledKey: 'alertSoundEnabled',
                      volKey: 'alertVolume',
                      label: tr.settingAlertSound,
                      icon: <Bell size={14} color="#f59e0b" />,
                    },
                    {
                      enabledKey: 'voiceEnabled',
                      volKey: 'voiceVolume',
                      label: tr.settingVoiceSound,
                      icon: <Mic size={14} color="#10b981" />,
                    },
                    {
                      enabledKey: 'ambientSoundEnabled',
                      volKey: 'ambientVolume',
                      label: tr.settingAmbientSound,
                      icon: <Activity size={14} color="#22d3ee" />,
                    },
                  ] as const
                ).map((ch) => {
                  const isOn = settings[ch.enabledKey];
                  const vol = settings[ch.volKey];
                  return (
                    <div className="audio-card" key={ch.enabledKey}>
                      <div
                        className="audio-card-head"
                        onClick={() =>
                          setSettings((prev) => ({
                            ...prev,
                            [ch.enabledKey]: !prev[ch.enabledKey],
                          }))
                        }
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {ch.icon} {ch.label}
                        </span>
                        <span className={`toggle-pill ${isOn ? 'on' : ''}`} />
                      </div>
                      <div className="volume-row">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={vol}
                          disabled={!settings.soundEnabled || !isOn}
                          className="volume-slider"
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              [ch.volKey]: Number(e.target.value),
                            }))
                          }
                        />
                        <span className="volume-val mono">{vol}%</span>
                      </div>
                    </div>
                  );
                })}

                {/* Voice Verbosity, OS Actor & Speech Speed */}
                <div className="audio-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-main)' }}>
                      {tr.settingVoiceMode}
                    </span>
                    <div className="segmented-group">
                      <button
                        type="button"
                        className={`seg-btn ${settings.voiceFilter === 'all' ? 'active' : ''}`}
                        style={{ padding: '2px 8px', fontSize: '10.5px' }}
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, voiceFilter: 'all' }))
                        }
                      >
                        {tr.voiceModeAll}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${settings.voiceFilter === 'important' ? 'active' : ''}`}
                        style={{ padding: '2px 8px', fontSize: '10.5px' }}
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, voiceFilter: 'important' }))
                        }
                      >
                        {tr.voiceModeImportant}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-main)', flexShrink: 0 }}>
                      {tr.settingVoiceActor}
                    </span>
                    <select
                      className="search-box"
                      style={{ flex: 1, minWidth: 0, padding: '3px 7px', fontSize: '11px' }}
                      value={settings.voiceURI}
                      disabled={!settings.soundEnabled || !settings.voiceEnabled}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, voiceURI: e.target.value }))
                      }
                    >
                      <option value="">{tr.voiceActorAuto}</option>
                      {englishVoices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="volume-row">
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>
                      {tr.settingVoiceRate}
                    </span>
                    <input
                      type="range"
                      min={75}
                      max={145}
                      value={Math.round(settings.voiceRate * 100)}
                      disabled={!settings.soundEnabled || !settings.voiceEnabled}
                      className="volume-slider"
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          voiceRate: Number(e.target.value) / 100,
                        }))
                      }
                    />
                    <span className="volume-val mono">{settings.voiceRate.toFixed(2)}x</span>
                  </div>
                </div>

                <div className="audio-card">
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {tr.testSoundsLabel}
                  </span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '5px' }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ justifyContent: 'center', padding: '5px 6px', fontSize: '11px' }}
                      onClick={() => {
                        unlockAudioContext();
                        playTypingBurst(Math.max(0.4, typingVol || settings.masterVolume / 100), 3);
                      }}
                    >
                      {tr.btnTestKey}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ justifyContent: 'center', padding: '5px 6px', fontSize: '11px' }}
                      onClick={() => {
                        unlockAudioContext();
                        playDataTransmission(Math.max(0.4, dataFlowVol || settings.masterVolume / 100));
                      }}
                    >
                      {tr.btnTestStream}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ justifyContent: 'center', padding: '5px 6px', fontSize: '11px' }}
                      onClick={() => {
                        unlockAudioContext();
                        playNotificationChime('success', Math.max(0.5, alertVol));
                        speakAgentAnnouncement(
                          buildEnglishVoiceLine('sample'),
                          Math.max(0.6, voiceVol || settings.masterVolume / 100),
                          Math.floor(Math.random() * 10),
                          {
                            urgent: true,
                            voiceURI: settings.voiceURI,
                            voiceRate: settings.voiceRate,
                          }
                        );
                      }}
                    >
                      {tr.btnTestVoice}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ justifyContent: 'center', padding: '5px 6px', fontSize: '11px' }}
                      onClick={() => {
                        unlockAudioContext();
                        playNotificationChime('error', Math.max(0.5, alertVol || settings.masterVolume / 100));
                      }}
                    >
                      {tr.btnTestError}
                    </button>
                  </div>
                </div>
              </>
            )}

            {settingsTab === 'system' && (
              <>
                {!desktopRuntime && (
                  <div
                    className="setting-row"
                    style={{
                      cursor: 'default',
                      flexDirection: 'column',
                      alignItems: 'stretch',
                      gap: '6px',
                    }}
                  >
                    <label htmlFor="bridge-url" style={{ fontSize: '12px' }}>
                      Telemetry bridge (Tailscale)
                    </label>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input
                        id="bridge-url"
                        className="search-box mono"
                        style={{ flex: 1, minWidth: 0 }}
                        value={bridgeInput}
                        placeholder="https://may-cong-ty-iit.tail30ae8f.ts.net"
                        onChange={(e) => setBridgeInput(e.target.value)}
                        onBlur={() => setBridgeInput(resolveBridgeBase())}
                      />
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '6px 10px' }}
                        onClick={() => {
                          persistBridgeBase(bridgeInput);
                          persistBridgeToken(bridgeTokenInput);
                          setBridgeBase(resolveBridgeBase());
                          setFeedEpoch((prev) => prev + 1);
                          setSettingsOpen(false);
                        }}
                      >
                        Connect
                      </button>
                    </div>
                    <input
                      type="password"
                      className="search-box mono"
                      value={bridgeTokenInput}
                      placeholder="Bridge Access Token / PIN (optional)"
                      onChange={(e) => setBridgeTokenInput(e.target.value)}
                    />
                    <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                      Mode {dataMode.toUpperCase()} · {describeBridgeBase(bridgeBase)}
                    </span>
                  </div>
                )}

                {desktopRuntime && (
                  <>
                    <div className="setting-row" style={{ cursor: 'default', flexDirection: 'column', alignItems: 'flex-start', gap: '3px' }}>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Hermes Home</span>
                      <span className="mono" style={{ fontSize: '11px', wordBreak: 'break-all' }}>
                        {snapshot.hermes_home}
                      </span>
                    </div>

                    <div
                      className="setting-row"
                      style={{
                        cursor: 'default',
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        gap: '6px',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px' }}>
                        <Shield size={13} color="#38bdf8" /> Remote Bridge Access Token (Optional)
                      </span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                          type="password"
                          className="search-box mono"
                          style={{ flex: 1, minWidth: 0 }}
                          value={desktopBridgeToken}
                          placeholder="Leave empty for open Tailscale access"
                          onChange={(e) => setDesktopBridgeToken(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '6px 10px' }}
                          onClick={() => {
                            invoke('set_bridge_token', { token: desktopBridgeToken })
                              .then(() => showToast('Updated remote bridge token'))
                              .catch((err) => showToast(String(err)));
                          }}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ flex: 1, justifyContent: 'center', padding: '8px' }}
                    onClick={() => {
                      void handleCaptureScreenshot();
                      setSettingsOpen(false);
                    }}
                  >
                    <ImageIcon size={13} color="#38bdf8" /> {tr.settingScreenshot}
                  </button>

                  <button
                    type="button"
                    className="btn active"
                    style={{ flex: 1, justifyContent: 'center', padding: '8px' }}
                    onClick={() => {
                      handleRefresh();
                      setSettingsOpen(false);
                    }}
                  >
                    <RefreshCw size={13} /> {tr.settingRefreshNow}
                  </button>
                </div>

                <button
                  type="button"
                  className="setting-row"
                  style={{ justifyContent: 'center', color: '#f59e0b', marginTop: '2px' }}
                  onClick={() => {
                    setSettings({
                      ...DEFAULT_LAB_SETTINGS,
                      language: settings.language,
                      theme: settings.theme,
                    });
                    playInteractionSfx('click', 0.5);
                  }}
                >
                  <RotateCcw size={13} /> {tr.settingResetDefaults}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* New Agent Session / Kanban Task Modal */}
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

      {/* Ctrl+K Command Palette */}
      {paletteOpen && (
        <CommandPaletteModal
          agents={snapshot.agents}
          lang={settings.language}
          onClose={() => setPaletteOpen(false)}
          onSelectAgent={(id, openChat) => {
            handleSelectAgent(id);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            if (openChat) setRequestedTab('chat');
            else setRequestedTab('inspector');
          }}
          onCameraPreset={handleCameraPreset}
          onOpenSettings={(tab) => {
            if (tab) setSettingsTab(tab);
            setSettingsOpen(true);
          }}
          onOpenNewModal={() => setLaunchOpen(true)}
          onToggleTheme={() =>
            setSettings((prev) => ({
              ...prev,
              theme: prev.theme === 'dark' ? 'light' : 'dark',
            }))
          }
          onToggleHud={() =>
            setSettings((prev) => ({ ...prev, showHudPanels: !prev.showHudPanels }))
          }
          onToggleFullscreen={toggleFullscreen}
          onRefresh={handleRefresh}
        />
      )}

      {/* Double-click Workstation Live Terminal Focus Modal */}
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
