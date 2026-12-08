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
  MessageSquare,
  Moon,
  Plane,
  Radio,
  RefreshCw,
  RotateCw,
  Server,
  Sun,
} from 'lucide-react';
import { CameraPreset, LabSnapshot } from './types/hermes';
import { LabScene } from './components/three/LabScene';
import { AgentRosterPanel } from './components/hud/AgentRosterPanel';
import { InspectorAndStreamPanel } from './components/hud/InspectorAndStreamPanel';
import { formatCompactTokens } from './utils/labLayout';
import { LabSettings, loadLabSettings, saveLabSettings } from './utils/settingsStorage';

function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const EMPTY_SNAPSHOT: LabSnapshot = {
  hermes_home: 'Đang kết nối Hermes cục bộ...',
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

  // Persist user settings to localStorage whenever updated
  useEffect(() => {
    saveLabSettings(settings);
  }, [settings]);

  // Sync maxDesks setting to Rust poller & subscribe to live telemetry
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

  // Global keyboard shortcuts (1-5 camera presets, T theme, Space autoRotate, H HUD, Esc clear)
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
    snapshot.stats.total_input_tokens + snapshot.stats.total_output_tokens;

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
        {/* Top Bar */}
        <div className="glass-panel top-bar">
          <div className="brand-group">
            <div className="brand-badge">
              <Boxes size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">
                HERMES LABS 3D
                <span
                  className="pill"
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
                  Gateway {snapshot.gateway.running ? 'ONLINE' : 'OFFLINE'}
                  {snapshot.gateway.version ? ` v${snapshot.gateway.version}` : ''}
                </span>
                <span
                  className="pill"
                  style={{
                    color: tauriAvailable ? '#0ea5e9' : '#f59e0b',
                    borderColor: tauriAvailable
                      ? 'rgba(14, 165, 233, 0.35)'
                      : 'rgba(245, 158, 11, 0.35)',
                  }}
                >
                  <Radio size={11} />
                  {tauriAvailable ? 'LIVE HERMES' : 'CHƯA KẾT NỐI TAURI'}
                </span>
                <button
                  type="button"
                  className="pill"
                  style={{ cursor: 'pointer', color: '#0ea5e9', borderColor: 'rgba(14,165,233,0.35)' }}
                  onClick={() => handleCameraPreset('telemetry')}
                  title="Zoom đến Bảng Token & KPI 3D (Phím 4)"
                >
                  <Cpu size={12} />
                  <span className="mono">{formatCompactTokens(systemTotalTokens)} tok</span>
                </button>
                {errorAgentCount > 0 && (
                  <span
                    className="pill"
                    style={{ color: '#ef4444', borderColor: 'rgba(239,68,68,0.4)' }}
                    title="Số agent có cảnh báo lỗi trong errors.log"
                  >
                    <AlertTriangle size={12} />
                    {errorAgentCount} lỗi
                  </span>
                )}
              </div>
              <div className="brand-sub mono">{snapshot.hermes_home}</div>
            </div>
          </div>

          <div className="hud-actions">
            <button
              type="button"
              className={`btn ${cameraPreset === 'overview' ? 'active' : ''}`}
              onClick={() => handleCameraPreset('overview')}
              title="Phím 1"
            >
              <Camera size={13} /> Toàn cảnh
            </button>
            <button
              type="button"
              className={`btn ${cameraPreset === 'top' ? 'active' : ''}`}
              onClick={() => handleCameraPreset('top')}
              title="Phím 2"
            >
              Mặt bằng
            </button>
            <button
              type="button"
              className={`btn ${cameraPreset === 'core' ? 'active' : ''}`}
              onClick={() => handleCameraPreset('core')}
              title="Phím 3"
            >
              <Server size={13} /> Core
            </button>
            <button
              type="button"
              className={`btn ${cameraPreset === 'telemetry' ? 'active' : ''}`}
              onClick={() => handleCameraPreset('telemetry')}
              title="Phím 4"
            >
              <Cpu size={13} /> Token 3D
            </button>
            <button
              type="button"
              className={`btn ${cameraPreset === 'cron' ? 'active' : ''}`}
              onClick={() => handleCameraPreset('cron')}
              title="Phím 5"
            >
              <CalendarClock size={13} /> Cron 3D
            </button>

            <button
              type="button"
              className={`btn ${settings.autoRotate ? 'active' : ''}`}
              onClick={() =>
                setSettings((prev) => ({ ...prev, autoRotate: !prev.autoRotate }))
              }
              title="Tự động xoay camera (Space)"
            >
              <RotateCw size={13} />
            </button>

            <button
              type="button"
              className={`btn ${settings.showDrone ? 'active' : ''}`}
              onClick={() =>
                setSettings((prev) => ({ ...prev, showDrone: !prev.showDrone }))
              }
              title="Bật/tắt Drone tuần tra"
            >
              <Plane size={13} />
            </button>

            <button
              type="button"
              className={`btn ${settings.showAllBubbles ? 'active' : ''}`}
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  showAllBubbles: !prev.showAllBubbles,
                }))
              }
              title="Hiện bong bóng trạng thái trên đầu mọi nhân viên"
            >
              <MessageSquare size={13} />
            </button>

            <button
              type="button"
              className="btn"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  theme: prev.theme === 'dark' ? 'light' : 'dark',
                }))
              }
              title="Đổi Sáng / Tối (Phím T)"
            >
              {settings.theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
              {settings.theme === 'dark' ? 'Sáng' : 'Tối'}
            </button>

            <button
              type="button"
              className="btn"
              onClick={handleRefresh}
              title="Làm mới dữ liệu Hermes"
            >
              <RefreshCw size={13} />
            </button>

            <button
              type="button"
              className="btn"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  showHudPanels: !prev.showHudPanels,
                }))
              }
              title="Ẩn/hiện bảng điều khiển (Phím H)"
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
              Nhân viên: <strong>{snapshot.agents.length}</strong>
            </span>
            <span className="stat-item">
              Đang chạy: <strong style={{ color: '#0ea5e9' }}>{activeCount}</strong>
            </span>
            <span className="stat-item">
              Kanban: <strong style={{ color: '#818cf8' }}>{snapshot.kanban_tasks.length}</strong>
            </span>
            <span className="stat-item">
              Cron: <strong style={{ color: '#10b981' }}>{snapshot.cron_jobs.length}</strong>
            </span>
            <span className="stat-item">
              Tool calls:{' '}
              <strong style={{ color: '#f59e0b' }}>
                {snapshot.stats.total_tool_calls.toLocaleString('en-US')}
              </strong>
            </span>
            <span className="stat-item">
              Tổng Tokens:{' '}
              <strong className="mono">{formatCompactTokens(systemTotalTokens)}</strong>
            </span>
          </div>

          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            Phím tắt: 1-5 Đổi góc · T Sáng/Tối · Space Tự xoay · H Ẩn HUD · Esc Thoát chọn
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
