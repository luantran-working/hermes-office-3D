import { memo } from 'react';
import type { HostMetrics } from '../../types/hermes';
import type { Translations } from '../../utils/i18n';
import { formatCompactTokens } from '../../utils/labLayout';

interface BottomBarProps {
  tr: Translations;
  agentCount: number;
  activeCount: number;
  kanbanCount: number;
  cronCount: number;
  totalToolCalls: number;
  liveTokens: number;
  inFlightTokens: number;
  hostMetrics?: HostMetrics;
}

export const BottomBar = memo(function BottomBar({
  tr,
  agentCount,
  activeCount,
  kanbanCount,
  cronCount,
  totalToolCalls,
  liveTokens,
  inFlightTokens,
  hostMetrics,
}: BottomBarProps) {
  return (
    <div className="glass-panel bottom-bar">
      <div className="stats-row">
        <span className="stat-item">
          {tr.statAgents}: <strong>{agentCount}</strong>
        </span>
        <span className="stat-item">
          {tr.statActive}: <strong style={{ color: '#0ea5e9' }}>{activeCount}</strong>
        </span>
        <span className="stat-item">
          {tr.statKanban}: <strong style={{ color: '#818cf8' }}>{kanbanCount}</strong>
        </span>
        <span className="stat-item">
          {tr.statCron}: <strong style={{ color: '#10b981' }}>{cronCount}</strong>
        </span>
        <span className="stat-item">
          {tr.statTools}:{' '}
          <strong style={{ color: '#f59e0b' }}>
            {totalToolCalls.toLocaleString('en-US')}
          </strong>
        </span>
        <span className="stat-item">
          {tr.statTotalTokens}:{' '}
          <strong className="mono">{liveTokens.toLocaleString('en-US')}</strong>
          {inFlightTokens > 0 && (
            <span className="mono" style={{ color: '#10b981', marginLeft: '5px' }}>
              (+{formatCompactTokens(inFlightTokens)} live)
            </span>
          )}
        </span>
        {hostMetrics && hostMetrics.mem_total_mb > 0 && (
          <span
            className="stat-item mono"
            style={{ color: hostMetrics.cpu_percent > 85 ? '#ef4444' : '#38bdf8' }}
          >
            CPU {hostMetrics.cpu_percent.toFixed(0)}% · RAM {hostMetrics.mem_percent.toFixed(0)}%
          </span>
        )}
      </div>

      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
        {tr.shortcutsHint}
      </div>
    </div>
  );
});
