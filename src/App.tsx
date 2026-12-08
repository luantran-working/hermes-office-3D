import { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  Camera,
  Cpu,
  Eye,
  EyeOff,
  Languages,
  MessageSquare,
  Moon,
  Plane,
  RefreshCw,
  RotateCw,
  Server,
  Sun,
} from 'lucide-react';
import { CameraPreset, LabSnapshot } from './types/hermes';
import { LabScene } from './components/three/LabScene';
import { AgentRosterPanel } from './components/hud/AgentRosterPanel';
import { InspectorAndStreamPanel } from './components/hud/InspectorAndStreamPanel';
import { getTranslations } from './utils/i18n';
import { formatCompactTokens } from './utils/labLayout';
import { LabSettings, loadLabSettings, saveLabSettings } from './utils/settingsStorage';
import { useLiveTokenCounter } from './hooks/useLiveTokenCounter';

function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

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
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(settings.cameraPreset);
  const tauriAvailable = isTauriEnv();
  const tr = getTranslations(settings.language);

  useEffect(() => {
    saveLabSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!tauriAvailable) return;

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
  }, [tauriAvailable]);

  useEffect(() => {
    if (!tauriAvailable) return;
    invoke('set_max_desks', { maxDesks: settings.maxDesks }).catch(console.error);
  }, [tauriAvailable, settings.maxDesks]);

  const handleCameraPreset = useCallback((preset: Exclude<CameraPreset, 'focus'>) => {
    setCameraPreset(preset);
    setSettings((prev) => ({ ...prev, cameraPreset: preset }));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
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
        setSelectedAgentId(null);
        handleCameraPreset('overview');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCameraPreset]);

  const selectedAgent = useMemo(
    () => snapshot.agents.find((a) => a.id === selectedAgentId) ?? null,
    [snapshot.agents, selectedAgentId]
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

  const handleRefresh = () => {
    if (!tauriAvailable) return;
    invoke<LabSnapshot>('get_lab_snapshot', { maxDesks: settings.maxDesks })
      .then((snap) => setSnapshot(snap))
      .catch(console.error);
  };

  return (
    <div className="app-shell" data-theme={settings.theme}>
      {/* Fullscreen 3D Lab Viewport */}
      <div className="canvas-layer">
        <LabScene
          snapshot={snapshot}
          theme={settings.theme}
          lang={settings.language}
          selectedAgentId={selectedAgentId}
          onSelectAgent={handleSelectAgent}
          onFocusTelemetry={() => handleCameraPreset('telemetry')}
          onFocusCron={() => handleCameraPreset('cron')}
          showAllBubbles={settings.showAllBubbles}
          showDrone={settings.showDrone}
          autoRotate={settings.autoRotate}
          hideIdle={settings.hideIdle}
          cameraPreset={cameraPreset}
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
              title={`${tauriAvailable ? 'Live Hermes' : tr.notConnected} · ${snapshot.hermes_home}`}
              style={{
                color: snapshot.gateway.running ? '#10b981' : '#64748b',
                borderColor: snapshot.gateway.running
                  ? 'rgba(16, 185, 129, 0.35)'
                  : 'var(--panel-border)',
              }}
            >
              <span
                className={`status-dot ${snapshot.gateway.running ? 'pulse' : ''}`}
                style={{
                  background: snapshot.gateway.running ? '#10b981' : '#64748b',
                }}
              />
              {tauriAvailable
                ? `${snapshot.gateway.running ? tr.online : tr.offline}${snapshot.gateway.version ? ` v${snapshot.gateway.version}` : ''}`
                : tr.notConnected}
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

            {/* Compact Icon Controls */}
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
              className={`icon-btn ${settings.showDrone ? 'active' : ''}`}
              onClick={() =>
                setSettings((prev) => ({ ...prev, showDrone: !prev.showDrone }))
              }
              title={tr.tipDrone}
            >
              <Plane size={13} />
            </button>

            <button
              type="button"
              className={`icon-btn ${settings.showAllBubbles ? 'active' : ''}`}
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  showAllBubbles: !prev.showAllBubbles,
                }))
              }
              title={tr.tipBubbles}
            >
              <MessageSquare size={13} />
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
              className="icon-btn"
              onClick={handleRefresh}
              title={tr.tipRefresh}
            >
              <RefreshCw size={13} />
            </button>

            <button
              type="button"
              className="icon-btn"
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
                lang={settings.language}
                onChangeMaxDesks={(n) =>
                  setSettings((prev) => ({ ...prev, maxDesks: n }))
                }
                onToggleHideIdle={() =>
                  setSettings((prev) => ({ ...prev, hideIdle: !prev.hideIdle }))
                }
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
                onClearSelection={() => {
                  setSelectedAgentId(null);
                  handleCameraPreset('overview');
                }}
                onFocusTelemetryBoard={() => handleCameraPreset('telemetry')}
                onFocusCronStation={() => handleCameraPreset('cron')}
                onRefresh={handleRefresh}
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
    </div>
  );
}

export default App;
