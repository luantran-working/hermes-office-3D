import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, CheckCircle2, Coins, Pause, Play, Timer, Users } from 'lucide-react';
import type { LabTimeline, ThemeMode } from '../../types/hermes';
import type { Translations } from '../../utils/i18n';
import { formatCompactTokens } from '../../utils/labLayout';
import {
  REPLAY_SPEEDS,
  formatClock,
  hourTicks,
  markerColor,
  minutesActivity,
  peakActivity,
  timelineProgress,
  type ReplaySpeed,
} from '../../utils/replay';

interface ReplayBarProps {
  tr: Translations;
  timeline: LabTimeline;
  at: number;
  playing: boolean;
  speed: ReplaySpeed;
  loading: boolean;
  theme: ThemeMode;
  onSeek: (at: number) => void;
  onNudge: (deltaSecs: number) => void;
  onTogglePlay: () => void;
  onChangeSpeed: (speed: ReplaySpeed) => void;
  onClose: () => void;
}

/** Canvas is 84 px tall: 64 px of chart, the rest for the hour labels. */
const TRACK_HEIGHT = 84;
const CHART_TOP = 4;
const CHART_BOTTOM = 68;
const KEY_STEP_SECS = 300; // ←/→ = 5 minutes
const SHIFT_STEP_SECS = 60; // Shift+←/→ = 1 minute

function digestChips(timeline: LabTimeline, tr: Translations) {
  const { digest } = timeline;
  return [
    { key: 'sessions', icon: Users, label: tr.replayDigestSessions, value: String(digest.sessions) },
    {
      key: 'tokens',
      icon: Coins,
      label: tr.replayDigestTokens,
      value: formatCompactTokens(digest.tokens),
    },
    {
      key: 'cards',
      icon: CheckCircle2,
      label: tr.replayDigestCards,
      value: String(digest.cards_done),
    },
    { key: 'cron', icon: Timer, label: tr.replayDigestCron, value: String(digest.cron_runs) },
    { key: 'errors', icon: AlertTriangle, label: tr.replayDigestErrors, value: String(digest.errors) },
  ];
}

/**
 * Replay 24h bar: activity sparkline over the whole window, marker ticks and a
 * draggable playhead, plus transport controls. The canvas is decorative; the
 * keyboard/AT surface is the role="slider" overlay above it.
 */
export const ReplayBar = memo(function ReplayBar({
  tr,
  timeline,
  at,
  playing,
  speed,
  loading,
  theme,
  onSeek,
  onNudge,
  onTogglePlay,
  onChangeSpeed,
  onClose,
}: ReplayBarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [trackWidth, setTrackWidth] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const measure = () => setTrackWidth(track.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  /* ---- canvas: sparkline + markers + playhead ------------------------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || trackWidth <= 0 || timeline.minutes.length === 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(trackWidth * dpr);
    canvas.height = Math.round(TRACK_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, trackWidth, TRACK_HEIGHT);

    const dark = theme === 'dark';
    const axisColor = dark ? 'rgba(148,163,184,0.85)' : 'rgba(71,85,105,0.9)';
    const baselineColor = dark ? 'rgba(148,163,184,0.22)' : 'rgba(15,23,42,0.16)';
    const lineColor = dark ? '#7dd3fc' : '#0284c7';

    // Hour grid + labels (0h / 6h / 12h / 18h / 24h on a rolling window).
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'alphabetic';
    const ticks = hourTicks(timeline);
    ticks.forEach((tick, index) => {
      const x = timelineProgress(tick, timeline.from_ts, timeline.to_ts) * trackWidth;
      ctx.strokeStyle = baselineColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, CHART_TOP);
      ctx.lineTo(x + 0.5, CHART_BOTTOM);
      ctx.stroke();

      const label = `${Math.round(((tick - timeline.from_ts) / 3600) * 10) / 10}h`;
      ctx.fillStyle = axisColor;
      if (index === 0) {
        ctx.textAlign = 'left';
        ctx.fillText(label, 2, TRACK_HEIGHT - 5);
      } else if (index === ticks.length - 1) {
        ctx.textAlign = 'right';
        ctx.fillText(label, trackWidth - 2, TRACK_HEIGHT - 5);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(label, x, TRACK_HEIGHT - 5);
      }
    });

    // Activity area chart, one sample per minute.
    const peak = peakActivity(timeline.minutes) || 1;
    const stepX = timeline.minutes.length > 1 ? trackWidth / (timeline.minutes.length - 1) : trackWidth;
    const chartHeight = CHART_BOTTOM - CHART_TOP;
    const yFor = (minute: (typeof timeline.minutes)[number]) =>
      CHART_BOTTOM - Math.min(1, minutesActivity(minute) / peak) * chartHeight;

    const gradient = ctx.createLinearGradient(0, CHART_TOP, 0, CHART_BOTTOM);
    gradient.addColorStop(0, dark ? 'rgba(56,189,248,0.42)' : 'rgba(2,132,199,0.32)');
    gradient.addColorStop(1, 'rgba(56,189,248,0.02)');

    ctx.beginPath();
    ctx.moveTo(0, yFor(timeline.minutes[0]));
    timeline.minutes.forEach((minute, index) => ctx.lineTo(index * stepX, yFor(minute)));
    ctx.lineTo(trackWidth, CHART_BOTTOM);
    ctx.lineTo(0, CHART_BOTTOM);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    timeline.minutes.forEach((minute, index) => {
      const y = yFor(minute);
      if (index === 0) ctx.moveTo(0, y);
      else ctx.lineTo(index * stepX, y);
    });
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Event markers (errors draw wider so a crash is spottable at a glance).
    for (const marker of timeline.markers) {
      const x = timelineProgress(marker.ts, timeline.from_ts, timeline.to_ts) * trackWidth;
      ctx.strokeStyle = markerColor(marker.kind);
      ctx.globalAlpha = marker.kind === 'error' ? 0.9 : 0.55;
      ctx.lineWidth = marker.kind === 'error' ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, CHART_TOP);
      ctx.lineTo(x + 0.5, CHART_BOTTOM);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Playhead — a halo + solid core so it stays legible over dense activity spikes.
    const headX = timelineProgress(at, timeline.from_ts, timeline.to_ts) * trackWidth;
    const headColor = dark ? '#f8fafc' : '#0f172a';
    ctx.strokeStyle = headColor;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(headX + 0.5, CHART_TOP - 2);
    ctx.lineTo(headX + 0.5, CHART_BOTTOM + 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(headX + 0.5, CHART_TOP - 2);
    ctx.lineTo(headX + 0.5, CHART_BOTTOM + 2);
    ctx.stroke();
    ctx.fillStyle = headColor;
    ctx.beginPath();
    ctx.arc(headX, CHART_TOP - 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }, [timeline, at, trackWidth, theme]);

  /* ---- pointer scrubbing (mouse, pen, touch) -------------------------- */
  const seekFromClientX = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      onSeek(timeline.from_ts + ratio * (timeline.to_ts - timeline.from_ts));
    },
    [onSeek, timeline.from_ts, timeline.to_ts]
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      draggingRef.current = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic or stale pointer ids cannot be captured; dragging still works.
      }
      event.currentTarget.focus();
      seekFromClientX(event.clientX);
    },
    [seekFromClientX]
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      seekFromClientX(event.clientX);
    },
    [seekFromClientX]
  );

  const handlePointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const step = event.shiftKey ? SHIFT_STEP_SECS : KEY_STEP_SECS;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onNudge(-step);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        onNudge(step);
      } else if (event.key === 'Home') {
        event.preventDefault();
        onSeek(timeline.from_ts);
      } else if (event.key === 'End') {
        event.preventDefault();
        onSeek(timeline.to_ts);
      }
    },
    [onNudge, onSeek, timeline.from_ts, timeline.to_ts]
  );

  const clock = formatClock(at, timeline.to_ts);
  const chips = digestChips(timeline, tr);

  return (
    <div className="glass-panel replay-bar">
      <div className="replay-main">
        <span className="replay-stamp mono">
          <span
            className={`status-dot ${loading ? 'pulse' : ''}`}
            style={{ background: '#38bdf8' }}
            aria-hidden="true"
          />
          {tr.replayStamp(clock)}
        </span>

        <div className="replay-track" ref={trackRef}>
          <canvas ref={canvasRef} className="replay-canvas" aria-hidden="true" />
          <div
            className="replay-hit"
            role="slider"
            tabIndex={0}
            aria-label={tr.replayScrubber}
            aria-orientation="horizontal"
            aria-valuemin={Math.round(timeline.from_ts)}
            aria-valuemax={Math.round(timeline.to_ts)}
            aria-valuenow={Math.round(at)}
            aria-valuetext={tr.replayAtTime(clock)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleKeyDown}
          />
        </div>

        <div className="replay-controls">
          <button
            type="button"
            className="replay-btn"
            onClick={onTogglePlay}
            title={playing ? tr.replayPause : tr.replayPlay}
            aria-label={playing ? tr.replayPause : tr.replayPlay}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
          </button>

          <div className="replay-speeds" role="group" aria-label={tr.replaySpeedLabel}>
            {REPLAY_SPEEDS.map((value) => (
              <button
                key={value}
                type="button"
                className={`replay-btn mono ${speed === value ? 'active' : ''}`}
                onClick={() => onChangeSpeed(value)}
                aria-pressed={speed === value}
                aria-label={tr.replaySpeedTip(value)}
                title={tr.replaySpeedTip(value)}
              >
                {value}×
              </button>
            ))}
          </div>

          <button
            type="button"
            className="replay-btn replay-live"
            onClick={onClose}
            title={tr.replayLiveTip}
            aria-label={tr.replayLiveTip}
          >
            <span
              className="status-dot"
              style={{ background: '#10b981' }}
              aria-hidden="true"
            />
            {tr.replayLive}
          </button>
        </div>
      </div>

      <div className="replay-digest">
        {chips.map((chip) => {
          const Icon = chip.icon;
          return (
            <span className="replay-chip" key={chip.key}>
              <Icon size={11} aria-hidden="true" />
              {chip.label} <strong className="mono">{chip.value}</strong>
            </span>
          );
        })}
      </div>
    </div>
  );
});
