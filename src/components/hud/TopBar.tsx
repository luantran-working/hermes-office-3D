import { memo } from 'react';
import { TokenCounter } from './TokenCounter';
import {
  AlertTriangle,
  CalendarClock,
  Camera,
  Cpu,
  Eye,
  EyeOff,
  History,
  KanbanSquare,
  Languages,
  Map,
  Moon,
  RotateCw,
  Search,
  Server,
  Settings,
  Sun,
} from 'lucide-react';
import type { CameraPreset, ThemeMode } from '../../types/hermes';
import type { Language, Translations } from '../../utils/i18n';
import type { DataMode } from '../../utils/snapshotSource';
import { formatClock } from '../../utils/replay';

interface TopBarProps {
  tr: Translations;
  hermesHome: string;
  desktopRuntime: boolean;
  dataMode: DataMode;
  gatewayRunning: boolean;
  modeLabel: string;
  modeTitle: string;
  /** Playhead when replay 24h owns the scene; null on the live feed. */
  replayAt: number | null;
  liveTokens: number;
  tokensPerSec: number;
  isFlowing: boolean;
  activeCount: number;
  errorAgentCount: number;
  cameraPreset: CameraPreset;
  autoRotate: boolean;
  effectiveTheme: ThemeMode;
  language: Language;
  showHudPanels: boolean;
  replayActive: boolean;
  paletteOpen: boolean;
  settingsOpen: boolean;
  boardOpen: boolean;
  onCameraPreset: (preset: Exclude<CameraPreset, 'focus'>) => void;
  onToggleAutoRotate: () => void;
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
  onToggleHud: () => void;
  onToggleReplay: () => void;
  onOpenPalette: () => void;
  onOpenBoard: () => void;
  onOpenSettings: () => void;
}

export const TopBar = memo(function TopBar({
  tr,
  hermesHome,
  desktopRuntime,
  dataMode,
  gatewayRunning,
  modeLabel,
  modeTitle,
  replayAt,
  liveTokens,
  tokensPerSec,
  isFlowing,
  activeCount,
  errorAgentCount,
  cameraPreset,
  autoRotate,
  effectiveTheme,
  language,
  showHudPanels,
  replayActive,
  paletteOpen,
  settingsOpen,
  boardOpen,
  onCameraPreset,
  onToggleAutoRotate,
  onToggleTheme,
  onToggleLanguage,
  onToggleHud,
  onToggleReplay,
  onOpenPalette,
  onOpenBoard,
  onOpenSettings,
}: TopBarProps) {
  return (
    <div className="glass-panel top-bar">
      <div className="brand-group">
        <div className="brand-badge" title={hermesHome} style={{ overflow: 'hidden', padding: 0 }}>
          <img
            src="/logo.png"
            alt="Hermes Office 3D"
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>
        <span className="brand-title">HERMES OFFICE 3D</span>

        <span
          className="pill"
          title={modeTitle}
          style={{
            opacity: replayAt !== null ? 0.55 : 1,
            color: !desktopRuntime
              ? dataMode === 'bridge'
                ? '#0ea5e9'
                : '#f59e0b'
              : gatewayRunning
                ? '#10b981'
                : '#64748b',
            borderColor: !desktopRuntime
              ? dataMode === 'bridge'
                ? 'rgba(14, 165, 233, 0.45)'
                : 'rgba(245, 158, 11, 0.45)'
              : gatewayRunning
                ? 'rgba(16, 185, 129, 0.35)'
                : 'var(--panel-border)',
          }}
        >
          <span
            className={`status-dot ${gatewayRunning && desktopRuntime ? 'pulse' : ''}`}
            style={{
              background: !desktopRuntime
                ? dataMode === 'bridge'
                  ? '#0ea5e9'
                  : '#f59e0b'
                : gatewayRunning
                  ? '#10b981'
                  : '#64748b',
            }}
          />
          {modeLabel}
        </span>

        {replayAt !== null && (
          <span
            className="pill mono"
            style={{ color: '#a78bfa', borderColor: 'rgba(167,139,250,0.5)', background: 'rgba(129,140,248,0.14)' }}
            title={tr.replayOpenTip}
          >
            <History size={11} />
            {tr.replayStamp(formatClock(replayAt))}
          </span>
        )}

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
          onClick={() => onCameraPreset('telemetry')}
          title={tr.tipTokensPill}
        >
          {(isFlowing || activeCount > 0) && (
            <span className="status-dot pulse" style={{ background: '#38bdf8' }} />
          )}
          <Cpu size={11} />
          <TokenCounter value={liveTokens} />
          {tokensPerSec > 0 && (
            <span className="token-rate" style={{ color: '#10b981', fontSize: '10px' }}>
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
        <div className="segmented-group">
          <button
            type="button"
            className={`seg-btn ${cameraPreset === 'overview' ? 'active' : ''}`}
            onClick={() => onCameraPreset('overview')}
            title={`${tr.camOverview} (1)`}
            aria-label={`${tr.camOverview} (1)`}
          >
            <Camera size={12} /> {tr.camOverview}
          </button>
          <button
            type="button"
            className={`seg-btn ${cameraPreset === 'top' ? 'active' : ''}`}
            onClick={() => onCameraPreset('top')}
            title={`${tr.camTop} (2)`}
            aria-label={`${tr.camTop} (2)`}
          >
            <Map size={12} /> {tr.camTop}
          </button>
          <button
            type="button"
            className={`seg-btn ${cameraPreset === 'core' ? 'active' : ''}`}
            onClick={() => onCameraPreset('core')}
            title={`${tr.camCore} (3)`}
            aria-label={`${tr.camCore} (3)`}
          >
            <Server size={12} /> {tr.camCore}
          </button>
          <button
            type="button"
            className={`seg-btn ${cameraPreset === 'telemetry' ? 'active' : ''}`}
            onClick={() => onCameraPreset('telemetry')}
            title={`${tr.camTokens} (4)`}
            aria-label={`${tr.camTokens} (4)`}
          >
            <Cpu size={12} /> {tr.camTokens}
          </button>
          <button
            type="button"
            className={`seg-btn ${cameraPreset === 'cron' ? 'active' : ''}`}
            onClick={() => onCameraPreset('cron')}
            title={`${tr.camCron} (5)`}
            aria-label={`${tr.camCron} (5)`}
          >
            <CalendarClock size={12} /> {tr.camCron}
          </button>
        </div>

        <div className="toolbar-sep" />

        <button
          type="button"
          className={`icon-btn ${autoRotate ? 'active' : ''}`}
          onClick={onToggleAutoRotate}
          title={tr.tipAutoRotate}
        >
          <RotateCw size={13} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={effectiveTheme === 'dark' ? tr.tipThemeLight : tr.tipThemeDark}
        >
          {effectiveTheme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
        </button>

        <button
          type="button"
          className="icon-btn mono"
          onClick={onToggleLanguage}
          title={tr.tipLanguage}
        >
          <Languages size={12} />
          {language.toUpperCase()}
        </button>

        <button
          type="button"
          className={`icon-btn ${!showHudPanels ? 'active' : ''}`}
          onClick={onToggleHud}
          title={tr.tipToggleHud}
        >
          {showHudPanels ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>

        <button
          type="button"
          className={`icon-btn ${paletteOpen ? 'active' : ''}`}
          onClick={onOpenPalette}
          title="Command Palette (Ctrl+K)"
        >
          <Search size={13} />
        </button>

        <button
          type="button"
          className={`icon-btn ${boardOpen ? 'active' : ''}`}
          onClick={onOpenBoard}
          title={tr.tipBoard}
          aria-label={tr.boardTitle}
        >
          <KanbanSquare size={13} />
        </button>

        <button
          type="button"
          className={`icon-btn ${replayActive ? 'active' : ''}`}
          onClick={onToggleReplay}
          title={tr.replayOpenTip}
          aria-label={tr.replayOpenTip}
          aria-pressed={replayActive}
        >
          <History size={13} />
        </button>

        <button
          type="button"
          className={`icon-btn ${settingsOpen ? 'active' : ''}`}
          onClick={onOpenSettings}
          title={tr.tipSettings}
        >
          <Settings size={13} />
        </button>
      </div>
    </div>
  );
});
