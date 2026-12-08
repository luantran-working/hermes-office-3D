import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  Camera,
  Cpu,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Languages,
  Maximize2,
  MessageSquare,
  Minimize2,
  Moon,
  PawPrint,
  Plane,
  RefreshCw,
  RotateCw,
  Server,
  Settings,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import { CameraPreset, LabSnapshot } from './types/hermes';
import { LabScene } from './components/three/LabScene';
import { AgentRosterPanel } from './components/hud/AgentRosterPanel';
import { InspectorAndStreamPanel } from './components/hud/InspectorAndStreamPanel';
import { ChatLaunchRequest } from './components/hud/SessionChatPanel';
import { LaunchWorkModal } from './components/hud/LaunchWorkModal';
import { TerminalFocusModal } from './components/hud/TerminalFocusModal';
import { getTranslations } from './utils/i18n';
import { formatCompactTokens } from './utils/labLayout';
import { LabSettings, loadLabSettings, saveLabSettings } from './utils/settingsStorage';
import { useLiveTokenCounter } from './hooks/useLiveTokenCounter';
import { playNotificationChime } from './utils/soundEffects';
import {
  bridgeCandidates,
  describeBridgeBase,
  fetchBridgeSnapshot,
  isTauriEnv,
  persistBridgeBase,
  probeBridge,
  resolveBridgeBase,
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
  const [launchOpen, setLaunchOpen] = useState(false);
  const [terminalFocusAgentId, setTerminalFocusAgentId] = useState<string | null>(null);
  const [requestedTab, setRequestedTab] = useState<
    'inspector' | 'chat' | 'telemetry' | 'board' | 'stream' | 'procs' | null
  >(null);
  const [launchRequest, setLaunchRequest] = useState<ChatLaunchRequest | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const captureFnRef = useRef<(() => Promise<Blob | null>) | null>(null);
  const prevStatusMapRef = useRef<Map<string, string>>(new Map());
  const prevErrorCountRef = useRef<number>(0);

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
  const [feedEpoch, setFeedEpoch] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1440 : window.innerWidth
  );
  // Chat / terminal / kanban commands only exist inside the Tauri runtime.
  const commandsAvailable = dataMode === 'tauri';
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

  // Sound alerts on turn completion or new errors
  useEffect(() => {
    if (!snapshot.collected_at) return;
    const prevMap = prevStatusMapRef.current;
    if (prevMap.size > 0 && settings.soundEnabled) {
      let completedChime = false;
      for (const ag of snapshot.agents) {
        const old = prevMap.get(ag.id);
        if (
          (old === 'thinking' || old === 'tool_use' || old === 'working') &&
          (ag.status === 'completed' || ag.status === 'idle')
        ) {
          completedChime = true;
          break;
        }
      }
      const errCount = snapshot.agents.filter((a) => a.has_error).length;
      if (errCount > prevErrorCountRef.current) {
        playNotificationChime('error');
      } else if (completedChime) {
        playNotificationChime('success');
      }
      prevErrorCountRef.current = errCount;
    } else {
      prevErrorCountRef.current = snapshot.agents.filter((a) => a.has_error).length;
    }

    const nextMap = new Map<string, string>();
    for (const ag of snapshot.agents) {
      nextMap.set(ag.id, ag.status);
    }
    prevStatusMapRef.current = nextMap;
  }, [snapshot, settings.soundEnabled]);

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
          theme: prev.theme === 'dark' ? 'light' : 'dark',
        }));
      } else if (e.code === 'Space') {
        e.preventDefault();
        setSettings((prev) => ({ ...prev, autoRotate: !prev.autoRotate }));
      } else if (e.key.toLowerCase() === 'h') {
        setSettings((prev) => ({ ...prev, showHudPanels: !prev.showHudPanels }));
      } else if (e.key === 'Escape') {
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
  }, [handleCameraPreset, toggleFullscreen, settingsOpen, launchOpen, terminalFocusAgentId]);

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

  const handleSelectAgent = (id: string | null) => {
    setSelectedAgentId(id);
    if (id) {
      setCameraPreset('focus');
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
      data-theme={settings.theme}
      data-mode={dataMode}
    >
      {/* Fullscreen 3D Lab Viewport */}
      <div className="canvas-layer">
        <LabScene
          snapshot={snapshot}
          theme={settings.theme}
          lang={settings.language}
          selectedAgentId={selectedAgentId}
          projectFilter={projectFilter}
          onSelectAgent={handleSelectAgent}
          onInspectTerminal={(id) => setTerminalFocusAgentId(id)}
          onFocusTelemetry={() => handleCameraPreset('telemetry')}
          onFocusCron={() => handleCameraPreset('cron')}
          onRegisterCapture={(fn) => {
            captureFnRef.current = fn;
          }}
          showAllBubbles={settings.showAllBubbles && !compactViewport}
          showDrone={settings.showDrone}
          showPets={settings.showPets}
          autoRotate={settings.autoRotate}
          hideIdle={settings.hideIdle}
          cameraPreset={cameraPreset}
          quality={compactViewport && tauriAvailable ? 'lite' : 'high'}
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
                  theme: prev.theme === 'dark' ? 'light' : 'dark',
                }))
              }
              title={settings.theme === 'dark' ? tr.tipThemeLight : tr.tipThemeDark}
            >
              {settings.theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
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
              className={`icon-btn ${settingsOpen ? 'active' : ''}`}
              onClick={() => setSettingsOpen(true)}
              title={tr.tipSettings}
            >
              <Settings size={13} />
            </button>
          </div>
        </div>

        {/* Side Panels */}
        {settings.showHudPanels ? (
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
                lang={settings.language}
                requestedTab={requestedTab}
                launchRequest={launchRequest}
                onConsumeRequestedTab={() => setRequestedTab(null)}
                onConsumeLaunchRequest={() => setLaunchRequest(null)}
                onClearSelection={() => {
                  setSelectedAgentId(null);
                  handleCameraPreset('overview');
                }}
                onFocusTelemetryBoard={() => handleCameraPreset('telemetry')}
                onFocusCronStation={() => handleCameraPreset('cron')}
                onRefresh={handleRefresh}
                commandsAvailable={commandsAvailable}
              />
            </div>
          </div>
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
          </div>

          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            {tr.shortcutsHint}
          </div>
        </div>
      </div>

      {/* Toast Notice */}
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

      {/* Centered Settings Modal Dialog */}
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
                setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
              }
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Volume2 size={14} color="#10b981" /> {tr.settingSound}
              </span>
              <span className={`toggle-pill ${settings.soundEnabled ? 'on' : ''}`} />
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
                      setBridgeBase(resolveBridgeBase());
                      setFeedEpoch((prev) => prev + 1);
                      setSettingsOpen(false);
                    }}
                  >
                    Connect
                  </button>
                </div>
                <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                  Mode {dataMode.toUpperCase()} · {describeBridgeBase(bridgeBase)}
                </span>
              </div>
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
          </div>
        </div>
      )}

      {/* New Agent Session / Kanban Task Modal */}
      {launchOpen && (
        <LaunchWorkModal
          projects={snapshot.projects}
          lang={settings.language}
          onClose={() => setLaunchOpen(false)}
          onCreatedSession={(prompt, model, cwd) => {
            setSelectedAgentId(null);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            setRequestedTab('chat');
            setLaunchRequest({ id: Date.now(), prompt, model, cwd });
          }}
          onCreatedKanbanTask={handleRefresh}
        />
      )}

      {/* Double-click Workstation Live Terminal Focus Modal */}
      {terminalFocusAgent && (
        <TerminalFocusModal
          agent={terminalFocusAgent}
          lang={settings.language}
          onClose={() => setTerminalFocusAgentId(null)}
          onOpenChat={(agentId) => {
            setSelectedAgentId(agentId);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            setRequestedTab('chat');
          }}
        />
      )}
    </div>
  );
}

export default App;
