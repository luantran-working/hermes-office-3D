import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { LabSnapshot } from '../../types/hermes';

interface PerfOverlayProps {
  snapshot: LabSnapshot;
}

/**
 * Guardrail perf overlay (card t_34dd1855).
 *
 * Dev/diagnostic only — enabled via Settings → System or `?perf=1`, never in
 * release builds by default. Shows the numbers the P0/P1 acceptance criteria
 * are measured against:
 * - FPS (rolling 60 frames) + React renders/sec (this overlay's own counter)
 * - WebGL draw calls + triangles + geometries/textures (1Hz probe written by LabScene)
 * - Snapshot payload KB + tick interval ms (Rust `collected_at` deltas)
 *   + Rust `collect_ms` wall time inside `collect_snapshot()`
 * - Minimap draws/10s (dirty-flag loop counter)
 */
export const PerfOverlay = memo(function PerfOverlay({ snapshot }: PerfOverlayProps) {
  const [fps, setFps] = useState(0);
  const [rendersPerSec, setRendersPerSec] = useState(0);
  const [minimapDraws, setMinimapDraws] = useState(0);
  const [glStats, setGlStats] = useState<{
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
  } | null>(null);
  const rendersRef = useRef(0);
  rendersRef.current += 1;

  // FPS: rolling average over the last 60 rAF deltas.
  useEffect(() => {
    const deltas: number[] = [];
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      deltas.push(now - last);
      last = now;
      if (deltas.length >= 60) {
        const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
        setFps(Math.round(1000 / Math.max(avg, 0.01)));
        deltas.length = 0;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Sample 1Hz counters: own renders, minimap draws, renderer stats.
  useEffect(() => {
    let lastMinimap = 0;
    const id = window.setInterval(() => {
      setRendersPerSec(rendersRef.current);
      rendersRef.current = 0;
      const w = window as unknown as {
        __minimapDraws?: number;
        __rendererStats?: { calls: number; triangles: number; geometries: number; textures: number };
      };
      setMinimapDraws((w.__minimapDraws ?? 0) - lastMinimap);
      lastMinimap = w.__minimapDraws ?? 0;
      if (w.__rendererStats) setGlStats({ ...w.__rendererStats });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const payloadKb = useMemo(() => {
    try {
      return JSON.stringify(snapshot).length / 1024;
    } catch {
      return 0;
    }
  }, [snapshot]);

  const tickMs = useTickMs(snapshot.collected_at);

  const fpsColor = fps >= 50 ? '#4ade80' : fps >= 30 ? '#f59e0b' : '#ef4444';

  return (
    <div
      className="mono"
      style={{
        position: 'absolute',
        // Canvas layer spans full width behind the HUD rails — pin to the
        // visible center strip (bottom-center, above the shortcut bar) so the
        // right rail never occludes it.
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: 44,
        zIndex: 90,
        padding: '8px 10px',
        borderRadius: 10,
        border: '1px solid rgba(56, 189, 248, 0.35)',
        background: 'rgba(4, 10, 22, 0.9)',
        color: '#bae6fd',
        fontSize: 10.5,
        lineHeight: 1.6,
        minWidth: 210,
        pointerEvents: 'none',
        backdropFilter: 'blur(8px)',
      }}
    >
      <div style={{ fontWeight: 800, color: '#38bdf8', marginBottom: 2 }}>PERF · dev only</div>
      <div>
        FPS <strong style={{ color: fpsColor }}>{fps}</strong>
        {'  '}· React <strong>{rendersPerSec}/s</strong>
      </div>
      <div>
        GL calls <strong>{glStats ? glStats.calls : '—'}</strong>
        {'  '}· tris <strong>{glStats ? glStats.triangles.toLocaleString('en-US') : '—'}</strong>
      </div>
      <div>
        GL mem <strong>{glStats ? `${glStats.geometries} geo / ${glStats.textures} tex` : '—'}</strong>
        {'  '}· collect <strong>{snapshot.collect_ms == null ? '—' : `${snapshot.collect_ms.toFixed(1)} ms`}</strong>
      </div>
      <div>
        payload <strong>{payloadKb.toFixed(1)} KB</strong>
        {'  '}· tick <strong>{tickMs === null ? '—' : `${tickMs.toFixed(0)} ms`}</strong>
      </div>
      <div>
        minimap <strong>{minimapDraws}/s</strong>
        {'  '}· sessions <strong>{snapshot.agents.length}</strong>
        {'  '}· events <strong>{snapshot.events.length}</strong>
      </div>
    </div>
  );
});

/** Rolling average of Rust `collected_at` deltas (seconds → ms). */
function useTickMs(collectedAt: number): number | null {
  const [tickMs, setTickMs] = useState<number | null>(null);
  const lastRef = useRef<number>(0);
  const samplesRef = useRef<number[]>([]);
  useEffect(() => {
    if (!collectedAt) return;
    const prev = lastRef.current;
    lastRef.current = collectedAt;
    if (!prev || collectedAt <= prev) return;
    samplesRef.current.push((collectedAt - prev) * 1000);
    if (samplesRef.current.length > 10) samplesRef.current.shift();
    const avg =
      samplesRef.current.reduce((a, b) => a + b, 0) / samplesRef.current.length;
    setTickMs(avg);
  }, [collectedAt]);
  return tickMs;
}
