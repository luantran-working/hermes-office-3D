import { memo, MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { Compass, X } from 'lucide-react';
import * as THREE from 'three';
import { AgentNode, CameraPreset, ThemeMode } from '../../types/hermes';
import { Language, getTranslations } from '../../utils/i18n';
import {
  computeAgentPositions,
  CRON_STATION_POS,
  GATEWAY_CORE_POS,
  getStatusMeta,
} from '../../utils/labLayout';

interface Minimap2DProps {
  agents: AgentNode[];
  selectedAgentId: string | null;
  livePositionsRef: MutableRefObject<Map<string, THREE.Vector3>>;
  hideIdle: boolean;
  projectFilter: string | null;
  maxDesks: 8 | 12 | 20;
  theme: ThemeMode;
  lang: Language;
  compact: boolean;
  showHudPanels: boolean;
  /** Extra px to lift the dock (the Replay bar sits between it and the bottom bar). */
  bottomLift?: number;
  onSelectAgent: (id: string) => void;
  onCameraPreset: (preset: Exclude<CameraPreset, 'focus'>) => void;
  onHideMinimap: () => void;
}

const LANDMARKS: Array<{
  id: 'core' | 'telemetry' | 'cron' | 'kanban' | 'coffee' | 'wc';
  x: number;
  z: number;
  w: number;
  h: number;
  label: string;
  color: string;
  preset?: Exclude<CameraPreset, 'focus'>;
}> = [
  { id: 'core', x: GATEWAY_CORE_POS[0], z: GATEWAY_CORE_POS[2], w: 2.5, h: 2.5, label: 'CORE', color: '#38bdf8', preset: 'core' },
  { id: 'telemetry', x: 5.15, z: -6.75, w: 4.8, h: 0.7, label: 'TOK', color: '#0ea5e9', preset: 'telemetry' },
  { id: 'cron', x: CRON_STATION_POS[0], z: CRON_STATION_POS[2], w: 1.1, h: 2.2, label: 'CRON', color: '#10b981', preset: 'cron' },
  { id: 'kanban', x: -9.15, z: -1.6, w: 0.7, h: 3.3, label: 'KAN', color: '#818cf8', preset: 'kanban' },
  { id: 'coffee', x: 8.1, z: -5.6, w: 2.0, h: 1.2, label: '☕', color: '#f59e0b', preset: 'overview' },
  { id: 'wc', x: -8.55, z: -5.5, w: 1.7, h: 2.1, label: 'WC', color: '#22d3ee', preset: 'overview' },
];

export const Minimap2D = memo(function Minimap2D({
  agents,
  selectedAgentId,
  livePositionsRef,
  hideIdle,
  projectFilter,
  maxDesks,
  theme,
  lang,
  compact,
  showHudPanels,
  bottomLift = 0,
  onSelectAgent,
  onCameraPreset,
  onHideMinimap,
}: Minimap2DProps) {
  const tr = getTranslations(lang);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const visibleAgents = useMemo(() => {
    return agents.filter((a) => {
      if (projectFilter && a.project_name !== projectFilter) return false;
      if (!hideIdle) return true;
      return (
        a.id === selectedAgentId ||
        a.has_error ||
        a.status === 'thinking' ||
        a.status === 'tool_use' ||
        a.status === 'working'
      );
    });
  }, [agents, hideIdle, projectFilter, selectedAgentId]);

  const placements = useMemo(
    () =>
      computeAgentPositions(visibleAgents, {
        retainIds: agents.map((a) => a.id),
      }),
    // agents array identity changes per tick; depend on a stable key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleAgents]
  );

  const size = compact ? 118 : 164;
  const worldMinX = -10.2;
  const worldMaxX = 10.2;
  const worldMinZ = -7.6;
  const worldMaxZ = maxDesks > 12 ? 14.2 : 8.2;

  // Project world coords to canvas px (used by click hit-testing below).
  // The rAF draw loop owns its own copy (toC) so prop ticks never restart it.

  const toWorld = (cx: number, cy: number): [number, number] => {
    const pad = 8;
    const drawW = size - pad * 2;
    const drawH = size - pad * 2;
    const nx = (cx - pad) / drawW;
    const nz = (cy - pad) / drawH;
    return [
      worldMinX + nx * (worldMaxX - worldMinX),
      worldMinZ + nz * (worldMaxZ - worldMinZ),
    ];
  };

  // ---- rAF + dirty-flag render loop (t_b616237a) ---------------------------
  // Previously: setInterval(draw, 85) + effect deps on visibleAgents/
  // placements (new identity every tick) = teardown + redraw forever, even
  // fully idle. Now: one persistent rAF loop, latest inputs via ref, redraw
  // only when the signature or live positions actually change. The animated
  // radar sweep/pulse runs only while an agent is active; fully idle the
  // canvas is static (0 draws in 10s idle — see perf overlay counter).
  const drawInputsRef = useRef({
    visibleAgents,
    placements,
    selectedAgentId,
    theme,
    lang,
    size,
    compact,
    maxDesks,
  });
  drawInputsRef.current = {
    visibleAgents,
    placements,
    selectedAgentId,
    theme,
    lang,
    size,
    compact,
    maxDesks,
  };
  const minimapDrawsRef = useRef(0);

  useEffect(() => {
    let raf = 0;
    let lastSig = '';
    let lastLiveKey = '';
    let lastActiveDraw = 0;

    const sigOf = () => {
      const s = drawInputsRef.current;
      return [
        s.size,
        s.compact ? 1 : 0,
        s.maxDesks,
        s.theme,
        s.lang,
        s.selectedAgentId ?? '-',
        s.visibleAgents.map((a) => `${a.id}:${a.status}:${a.has_error ? 1 : 0}`).join(','),
      ].join('|');
    };

    const liveKeyOf = () => {
      const live = livePositionsRef.current;
      if (live.size === 0) return '';
      const parts: string[] = [];
      drawInputsRef.current.visibleAgents.forEach((ag) => {
        const p = live.get(ag.id);
        if (p) parts.push(`${ag.id}:${p.x.toFixed(2)},${p.z.toFixed(2)}`);
      });
      return parts.join(';');
    };

    const draw = () => {
      const s = drawInputsRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { size, theme: th, lang: lg, visibleAgents: va, placements: pl, selectedAgentId: sel, maxDesks: md, compact: cp } = s;

      const wMinX = -10.2;
      const wMaxX = 10.2;
      const wMinZ = -7.6;
      const wMaxZ = md > 12 ? 14.2 : 8.2;
      const toC = (wx: number, wz: number): [number, number] => {
        const pad = 8;
        const drawW = size - pad * 2;
        const drawH = size - pad * 2;
        return [pad + ((wx - wMinX) / (wMaxX - wMinX)) * drawW, pad + ((wz - wMinZ) / (wMaxZ - wMinZ)) * drawH];
      };

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isDark = th === 'dark';
      ctx.clearRect(0, 0, size, size);

      // Floor background
      ctx.fillStyle = isDark ? 'rgba(6, 12, 26, 0.92)' : 'rgba(226, 232, 240, 0.92)';
      ctx.fillRect(0, 0, size, size);

      // Subtle radar grid rings around Gateway Core
      const [coreCx, coreCy] = toC(GATEWAY_CORE_POS[0], GATEWAY_CORE_POS[2]);
      ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.18)';
      ctx.lineWidth = 1;
      [26, 56, 88, 122].forEach((r) => {
        ctx.beginPath();
        ctx.arc(coreCx, coreCy, r, 0, Math.PI * 2);
        ctx.stroke();
      });

      const anyActive = va.some(
        (a) => a.has_error || a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
      );

      // Animated radar sweep wedge — only while something is active (idle = static, 0 draws)
      if (anyActive) {
        const sweepAng = (performance.now() * 0.0014) % (Math.PI * 2);
        const grad = ctx.createRadialGradient(coreCx, coreCy, 2, coreCx, coreCy, 95);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(coreCx, coreCy);
        ctx.arc(coreCx, coreCy, 95, sweepAng, sweepAng + 0.55);
        ctx.closePath();
        ctx.fill();
      }

      // Central Aisle Corridor
      const [aisleL, aisleT] = toC(-1.05, -3.5);
      const [aisleR, aisleB] = toC(1.05, wMaxZ - 0.5);
      ctx.fillStyle = isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(148, 163, 184, 0.35)';
      ctx.fillRect(aisleL, aisleT, aisleR - aisleL, aisleB - aisleT);

      // Static Landmarks (Core, WC, Coffee, Telemetry, Kanban, Cron)
      const scaleX = (size - 16) / (wMaxX - wMinX);
      const scaleZ = (size - 16) / (wMaxZ - wMinZ);
      for (const lm of LANDMARKS) {
        const [lx, ly] = toC(lm.x, lm.z);
        const rw = Math.max(6, lm.w * scaleX);
        const rh = Math.max(6, lm.h * scaleZ);
        ctx.fillStyle = `${lm.color}2e`;
        ctx.strokeStyle = lm.color;
        ctx.lineWidth = 1;
        ctx.fillRect(lx - rw / 2, ly - rh / 2, rw, rh);
        ctx.strokeRect(lx - rw / 2, ly - rh / 2, rw, rh);
        if (!cp || lm.id === 'core' || lm.id === 'wc' || lm.id === 'coffee') {
          ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
          ctx.font = '700 7.5px "Geist Mono Variable", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lm.label, lx, ly);
        }
      }

      // Desk rectangles + Live Agent Dots
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);
      va.forEach((ag) => {
        const p = pl.get(ag.id);
        if (!p) return;
        const meta = getStatusMeta(ag.status, lg);
        const isSel = ag.id === sel;

        // Desk footprint
        const [dx, dy] = toC(p.position[0], p.position[2]);
        const dw = 1.8 * scaleX;
        const dh = 0.9 * scaleZ;
        ctx.fillStyle = isDark ? 'rgba(51, 65, 85, 0.7)' : 'rgba(100, 116, 139, 0.45)';
        ctx.fillRect(dx - dw / 2, dy - dh / 2, dw, dh);

        // Live world position (tracks walking to Coffee / WC!)
        const live = livePositionsRef.current.get(ag.id);
        const wx = live ? live.x : p.position[0];
        const wz = live ? live.z : p.position[2] + 0.65;
        const [ax, ay] = toC(wx, wz);

        if (isSel || ag.has_error) {
          ctx.strokeStyle = ag.has_error ? `rgba(239, 68, 68, ${0.4 + pulse * 0.6})` : '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(ax, ay, isSel ? 6.2 : 5.4, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = ag.has_error ? '#ef4444' : meta.color;
        ctx.beginPath();
        ctx.arc(ax, ay, isSel ? 4.0 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      });

      minimapDrawsRef.current += 1;
      (window as unknown as { __minimapDraws?: number }).__minimapDraws = minimapDrawsRef.current;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const sig = sigOf();
      const liveKey = liveKeyOf();
      const s = drawInputsRef.current;
      const anyActive = s.visibleAgents.some(
        (a) => a.has_error || a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
      );
      if (sig !== lastSig || liveKey !== lastLiveKey) {
        lastSig = sig;
        lastLiveKey = liveKey;
        lastActiveDraw = now;
        draw();
      } else if (anyActive && now - lastActiveDraw >= 120) {
        // Active scene: keep the sweep/pulse alive at ~8fps, not 60.
        lastActiveDraw = now;
        draw();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // Runs once: inputs flow through drawInputsRef so prop ticks never
    // restart the loop (the old dep array did exactly that).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const [wx, wz] = toWorld(cx, cy);

    // 1. Check closest agent live dot or desk
    let bestId: string | null = null;
    let bestDist = 1.45;
    for (const ag of visibleAgents) {
      const live = livePositionsRef.current.get(ag.id);
      const p = placements.get(ag.id);
      const ax = live ? live.x : p?.position[0] ?? 999;
      const az = live ? live.z : p ? p.position[2] + 0.5 : 999;
      const d = Math.hypot(wx - ax, wz - az);
      if (d < bestDist) {
        bestDist = d;
        bestId = ag.id;
      }
    }
    if (bestId) {
      onSelectAgent(bestId);
      return;
    }

    // 2. Check static landmarks
    for (const lm of LANDMARKS) {
      if (
        Math.abs(wx - lm.x) <= lm.w * 0.65 &&
        Math.abs(wz - lm.z) <= lm.h * 0.65 &&
        lm.preset
      ) {
        onCameraPreset(lm.preset);
        return;
      }
    }

    onCameraPreset('overview');
  };

  const dockStyle: React.CSSProperties = compact
    ? {
        position: 'fixed',
        right: '10px',
        top: showHudPanels ? '92px' : '64px',
        zIndex: 25,
      }
    : {
        position: 'fixed',
        left: showHudPanels ? '294px' : '14px',
        bottom: `${54 + bottomLift}px`,
        zIndex: 25,
      };

  return (
    <div
      className="glass-panel"
      style={{
        ...dockStyle,
        pointerEvents: 'auto',
        padding: '6px',
        borderRadius: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        transition: 'left 0.2s ease, top 0.2s ease',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          padding: '0 2px',
        }}
      >
        <span
          className="mono"
          style={{
            fontSize: '9.5px',
            fontWeight: 700,
            color: '#38bdf8',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          <Compass size={11} /> {tr.radarLabel}
        </span>
        <button
          type="button"
          className="icon-btn"
          style={{ width: '18px', height: '18px', minWidth: '18px', borderRadius: '5px' }}
          onClick={onHideMinimap}
          title="Hide Minimap (M)"
        >
          <X size={10} />
        </button>
      </div>
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '8px',
          cursor: 'crosshair',
          border: '1px solid var(--panel-border)',
          display: 'block',
        }}
      />
    </div>
  );
});
