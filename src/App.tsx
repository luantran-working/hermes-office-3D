import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Boxes,
  Camera,
  Eye,
  EyeOff,
  MessageSquare,
  Moon,
  Plane,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCw,
  Server,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { CameraPreset, LabSnapshot, RevenueMetrics, ThemeMode } from './types/hermes';
import { buildDemoSnapshot } from './utils/demoSimulation';
import { advanceRevenueTick, createInitialRevenue } from './utils/revenueEngine';
import { LabScene } from './components/three/LabScene';
import { AgentRosterPanel } from './components/hud/AgentRosterPanel';
import { InspectorAndStreamPanel } from './components/hud/InspectorAndStreamPanel';
import { formatCompactTokens } from './utils/labLayout';

function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function App() {
  const [liveSnapshot, setLiveSnapshot] = useState<LabSnapshot | null>(null);
  const [demoMode, setDemoMode] = useState<boolean>(() => !isTauriEnv());
  const [demoTick, setDemoTick] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [showAllBubbles, setShowAllBubbles] = useState(false);
  const [showHudPanels, setShowHudPanels] = useState(true);
  const [showDrone, setShowDrone] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [revenue, setRevenue] = useState<RevenueMetrics>(() => createInitialRevenue());
  const [revenueTick, setRevenueTick] = useState(0);

  // Subscribe to Tauri live telemetry events & initial snapshot
  useEffect(() => {
    if (!isTauriEnv()) return;

    let unlistenFn: (() => void) | undefined;
    invoke<LabSnapshot>('get_lab_snapshot')
      .then((snap) => setLiveSnapshot(snap))
      .catch((err) => console.error('Failed to fetch initial lab snapshot:', err));

    listen<LabSnapshot>('lab-snapshot', (event) => {
      setLiveSnapshot(event.payload);
    })
      .then((unlisten) => {
        unlistenFn = unlisten;
      })
      .catch((err) => console.error('Failed to listen lab-snapshot:', err));

    return () => {
      if (unlistenFn) unlistenFn();
    };
  }, []);

  // Demo animation timer when Demo Swarm mode is active
  useEffect(() => {
    if (!demoMode) return;
    const id = window.setInterval(() => {
      setDemoTick((t) => t + 1);
    }, 2200);
    return () => window.clearInterval(id);
  }, [demoMode]);

  const snapshot = useMemo<LabSnapshot>(() => {
    if (demoMode || !liveSnapshot) {
      return buildDemoSnapshot(demoTick);
    }
    return liveSnapshot;
  }, [demoMode, liveSnapshot, demoTick]);

  // Realtime Revenue Ticker synchronized with agent activity
  useEffect(() => {
    const id = window.setInterval(() => {
      setRevenueTick((t) => t + 1);
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (revenueTick === 0) return;
    setRevenue((prev) => advanceRevenueTick(prev, snapshot.agents, revenueTick));
  }, [revenueTick, snapshot.agents]);

  const selectedAgent = useMemo(
    () => snapshot.agents.find((a) => a.id === selectedAgentId) ?? null,
    [snapshot.agents, selectedAgentId]
  );

  const activeCount = snapshot.agents.filter(
    (a) => a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
  ).length;

  const totalTokens = snapshot.agents.reduce(
    (sum, a) => sum + a.input_tokens + a.output_tokens,
    0
  );

  const handleSelectAgent = (id: string | null) => {
    setSelectedAgentId(id);
    if (id) {
      setCameraPreset('focus');
    }
  };

  const handleRefresh = () => {
    if (isTauriEnv() && !demoMode) {
      invoke<LabSnapshot>('get_lab_snapshot')
        .then((snap) => setLiveSnapshot(snap))
        .catch(console.error);
    } else {
      setDemoTick((t) => t + 1);
    }
    setRevenueTick((t) => t + 1);
  };

  const handleBoostBurst = () => {
    if (!demoMode) setDemoMode(true);
    setDemoTick((t) => t + 1);
    setRevenueTick((t) => t + 1);
  };

  return (
    <div className="app-shell" data-theme={theme}>
      {/* Fullscreen 3D Lab Viewport */}
      <div className="canvas-layer">
        <LabScene
          snapshot={snapshot}
          revenue={revenue}
          theme={theme}
          selectedAgentId={selectedAgentId}
          onSelectAgent={handleSelectAgent}
          onFocusRevenue={() => setCameraPreset('revenue')}
          showAllBubbles={showAllBubbles}
          showDrone={showDrone}
          autoRotate={autoRotate}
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
                <button
                  type="button"
                  className="pill"
                  style={{ cursor: 'pointer', color: '#10b981', borderColor: 'rgba(16,185,129,0.35)' }}
                  onClick={() => setCameraPreset('revenue')}
                  title="Zoom đến Bảng Doanh Số 3D trong phòng lab"
                >
                  <TrendingUp size={12} />
                  <span className="mono">{revenue.todayRevenueVnd.toLocaleString('vi-VN')}₫</span>
                </button>
              </div>
              <div className="brand-sub mono">{snapshot.hermes_home}</div>
            </div>
          </div>

          <div className="hud-actions">
            <button
              type="button"
              className={`btn ${cameraPreset === 'overview' ? 'active' : ''}`}
              onClick={() => setCameraPreset('overview')}
            >
              <Camera size={13} /> Toàn cảnh
            </button>
            <button
              type="button"
              className={`btn ${cameraPreset === 'top' ? 'active' : ''}`}
              onClick={() => setCameraPreset('top')}
            >
              Mặt bằng
            </button>
            <button
              type="button"
              className={`btn ${cameraPreset === 'core' ? 'active' : ''}`}
              onClick={() => setCameraPreset('core')}
            >
              <Server size={13} /> Core
            </button>
            <button
              type="button"
              className={`btn ${cameraPreset === 'revenue' ? 'active' : ''}`}
              onClick={() => setCameraPreset('revenue')}
            >
              <TrendingUp size={13} /> Doanh số 3D
            </button>

            <button
              type="button"
              className={`btn ${autoRotate ? 'active' : ''}`}
              onClick={() => setAutoRotate((v) => !v)}
              title="Tự động xoay camera tham quan phòng lab"
            >
              <RotateCw size={13} />
            </button>

            <button
              type="button"
              className={`btn ${showDrone ? 'active' : ''}`}
              onClick={() => setShowDrone((v) => !v)}
              title="Bật/tắt Drone tuần tra trong lab"
            >
              <Plane size={13} />
            </button>

            <button
              type="button"
              className={`btn ${showAllBubbles ? 'active' : ''}`}
              onClick={() => setShowAllBubbles((v) => !v)}
              title="Hiện bong bóng trạng thái trên đầu mọi nhân viên"
            >
              <MessageSquare size={13} />
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              title="Chuyển chế độ Sáng / Tối cho cả phòng Lab 3D & HUD"
            >
              {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
              {theme === 'dark' ? 'Sáng' : 'Tối'}
            </button>

            <button
              type="button"
              className={`btn ${demoMode ? 'active' : ''}`}
              onClick={() => setDemoMode((v) => !v)}
              title="Chuyển đổi giữa dữ liệu Hermes thật trên máy và Demo Swarm"
            >
              {demoMode ? <Play size={13} /> : <Radio size={13} />}
              {demoMode ? 'Demo Swarm' : 'Live Hermes'}
            </button>

            {demoMode && (
              <button
                type="button"
                className="btn"
                onClick={handleBoostBurst}
                title="Đẩy nhanh chu kỳ xử lý & phát sinh giao dịch mới"
              >
                <Plus size={13} /> Chốt đơn / Step
              </button>
            )}

            <button
              type="button"
              className="btn"
              onClick={handleRefresh}
              title="Làm mới dữ liệu"
            >
              <RefreshCw size={13} />
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => setShowHudPanels((v) => !v)}
              title="Ẩn/hiện bảng điều khiển hai bên"
            >
              {showHudPanels ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
          </div>
        </div>

        {/* Side Panels */}
        {showHudPanels ? (
          <div className="middle-grid">
            <div className="left-rail">
              <AgentRosterPanel
                agents={snapshot.agents}
                selectedAgentId={selectedAgentId}
                onSelectAgent={(id) => handleSelectAgent(id)}
              />
            </div>

            <div className="right-rail">
              <InspectorAndStreamPanel
                selectedAgent={selectedAgent}
                events={snapshot.events}
                processes={snapshot.processes}
                revenue={revenue}
                onClearSelection={() => {
                  setSelectedAgentId(null);
                  setCameraPreset('overview');
                }}
                onFocusRevenueBoard={() => setCameraPreset('revenue')}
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
              Đang hoạt động: <strong style={{ color: '#0ea5e9' }}>{activeCount}</strong>
            </span>
            <span className="stat-item">
              Luồng kết nối: <strong style={{ color: '#f59e0b' }}>{snapshot.flows.length}</strong>
            </span>
            <span className="stat-item">
              Đơn chốt: <strong style={{ color: '#10b981' }}>{revenue.ordersCompleted}</strong>
            </span>
            <span className="stat-item">
              Tổng Tokens: <strong className="mono">{formatCompactTokens(totalTokens)}</strong>
            </span>
          </div>

          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            Kéo chuột xoay 3D · Click bàn/nhân viên xem code & luồng · Click Bảng Doanh Số 3D để zoom
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
