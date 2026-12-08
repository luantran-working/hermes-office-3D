import { useState } from 'react';
import { Activity, Bot, Cpu, Layers, Terminal, X } from 'lucide-react';
import { AgentNode, LiveLogEvent, ProcessInfo, SystemStats } from '../../types/hermes';
import {
  formatCompactTokens,
  formatRelativeTime,
  getStatusMeta,
} from '../../utils/labLayout';

interface InspectorAndStreamPanelProps {
  selectedAgent: AgentNode | null;
  agents: AgentNode[];
  events: LiveLogEvent[];
  processes: ProcessInfo[];
  stats: SystemStats;
  onClearSelection: () => void;
  onFocusTelemetryBoard: () => void;
}

export function InspectorAndStreamPanel({
  selectedAgent,
  agents,
  events,
  processes,
  stats,
  onClearSelection,
  onFocusTelemetryBoard,
}: InspectorAndStreamPanelProps) {
  const [tab, setTab] = useState<'inspector' | 'telemetry' | 'stream' | 'procs'>('telemetry');
  const [logQuery, setLogQuery] = useState('');
  const activeTab = !selectedAgent && tab === 'inspector' ? 'telemetry' : tab;

  const filteredEvents = events.filter((ev) => {
    if (!logQuery.trim()) return true;
    const q = logQuery.toLowerCase();
    return (
      ev.summary.toLowerCase().includes(q) ||
      ev.kind.toLowerCase().includes(q) ||
      (ev.session_id ?? '').toLowerCase().includes(q)
    );
  });

  const totalTokens = stats.total_input_tokens + stats.total_output_tokens;
  const cacheRate =
    stats.total_input_tokens > 0
      ? Math.min(100, (stats.total_cache_read_tokens / stats.total_input_tokens) * 100)
      : 0;
  const topAgents = agents.slice(0, 8);
  const maxAgentTok = Math.max(...topAgents.map((a) => a.input_tokens + a.output_tokens), 1);

  return (
    <div
      className="glass-panel"
      style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
    >
      <div className="panel-header" style={{ padding: '8px 10px', gap: '4px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
          {selectedAgent && (
            <button
              type="button"
              className={`btn ${activeTab === 'inspector' ? 'active' : ''}`}
              style={{ padding: '4px 8px', fontSize: '11px' }}
              onClick={() => setTab('inspector')}
            >
              <Bot size={12} /> Luồng
            </button>
          )}
          <button
            type="button"
            className={`btn ${activeTab === 'telemetry' ? 'active' : ''}`}
            style={{ padding: '4px 8px', fontSize: '11px' }}
            onClick={() => setTab('telemetry')}
          >
            <Cpu size={12} /> Token & KPI
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'stream' ? 'active' : ''}`}
            style={{ padding: '4px 8px', fontSize: '11px' }}
            onClick={() => setTab('stream')}
          >
            <Activity size={12} /> Logs ({events.length})
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'procs' ? 'active' : ''}`}
            style={{ padding: '4px 8px', fontSize: '11px' }}
            onClick={() => setTab('procs')}
          >
            <Terminal size={12} /> Procs ({processes.length})
          </button>
        </div>

        {selectedAgent && (
          <button
            type="button"
            className="btn"
            style={{ padding: '4px 6px' }}
            onClick={onClearSelection}
            title="Bỏ chọn agent"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className="scroll-area" style={{ padding: '10px 12px' }}>
        {activeTab === 'inspector' && selectedAgent ? (
          <div>
            <div style={{ marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ fontSize: '14px', fontWeight: 700 }}>{selectedAgent.name}</div>
                <span
                  className="pill"
                  style={{
                    color: getStatusMeta(selectedAgent.status).color,
                    background: getStatusMeta(selectedAgent.status).badgeBg,
                    borderColor: 'transparent',
                  }}
                >
                  {getStatusMeta(selectedAgent.status).label}
                </span>
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                {selectedAgent.title}
              </div>
              <div
                className="mono"
                style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', wordBreak: 'break-all' }}
              >
                ID: {selectedAgent.id}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                marginBottom: '12px',
              }}
            >
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Model</div>
                <div className="mono" style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px' }}>
                  {selectedAgent.model}
                </div>
              </div>
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Vai trò / Kênh</div>
                <div style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px' }}>
                  {selectedAgent.role} ({selectedAgent.channel})
                </div>
              </div>
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Tokens (In / Out)</div>
                <div className="mono" style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px' }}>
                  {formatCompactTokens(selectedAgent.input_tokens)} /{' '}
                  {formatCompactTokens(selectedAgent.output_tokens)}
                </div>
              </div>
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Hoạt động cuối</div>
                <div style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px' }}>
                  {formatRelativeTime(selectedAgent.last_activity_at)}
                </div>
              </div>
            </div>

            {selectedAgent.active_processes.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#d97706',
                    marginBottom: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Terminal size={12} /> Tiến trình đang chạy
                </div>
                {selectedAgent.active_processes.map((proc) => (
                  <div key={proc.session_id} className="event-row">
                    <div className="mono" style={{ fontSize: '10.5px', fontWeight: 600 }}>
                      PID {proc.pid}: {proc.command}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--text-soft)',
                marginBottom: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Layers size={12} color="#0ea5e9" /> Luồng thực thi gần nhất
            </div>
            {selectedAgent.recent_steps.length === 0 ? (
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Chưa ghi nhận bước thực thi chi tiết.
              </div>
            ) : (
              selectedAgent.recent_steps.map((step) => (
                <div key={step.id} className={`step-row ${step.role}`}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '10px',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span className="mono" style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                      {step.role.toUpperCase()}
                      {step.tool_name ? ` → ${step.tool_name}` : ''}
                    </span>
                    <span>{formatRelativeTime(step.timestamp)}</span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-soft)', marginTop: '2px', lineHeight: 1.35 }}>
                    {step.preview}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : activeTab === 'telemetry' ? (
          <div>
            <div className="event-row" style={{ padding: '12px', marginBottom: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  TỔNG TOKENS HỆ THỐNG (THẬT)
                </span>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '3px 8px', fontSize: '10.5px' }}
                  onClick={onFocusTelemetryBoard}
                >
                  Zoom bảng 3D
                </button>
              </div>
              <div
                className="mono"
                style={{ fontSize: '22px', fontWeight: 800, color: '#0ea5e9', marginTop: '6px' }}
              >
                {totalTokens.toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-soft)', marginTop: '4px' }}>
                In: <strong className="mono">{formatCompactTokens(stats.total_input_tokens)}</strong> · Out:{' '}
                <strong className="mono">{formatCompactTokens(stats.total_output_tokens)}</strong> · Cache:{' '}
                <strong style={{ color: '#10b981' }}>{cacheRate.toFixed(1)}%</strong>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                marginBottom: '10px',
              }}
            >
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>24h qua</div>
                <div className="mono" style={{ fontSize: '12px', fontWeight: 700, color: '#10b981', marginTop: '2px' }}>
                  {formatCompactTokens(stats.today_tokens)} tok
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                  {stats.today_tool_calls.toLocaleString('en-US')} tools
                </div>
              </div>
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Tổng phiên / Lệnh</div>
                <div className="mono" style={{ fontSize: '12px', fontWeight: 700, marginTop: '2px' }}>
                  {stats.total_sessions} sessions
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                  {stats.total_tool_calls.toLocaleString('en-US')} tools · {stats.total_messages.toLocaleString('en-US')} msgs
                </div>
              </div>
            </div>

            {/* Per-Agent Token Bar Chart */}
            <div className="event-row" style={{ padding: '10px 12px', marginBottom: '10px' }}>
              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '8px' }}>
                TOKEN THEO AGENT GẦN NHẤT
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: '5px', height: '64px' }}>
                {topAgents.map((ag) => {
                  const tok = ag.input_tokens + ag.output_tokens;
                  return (
                    <div
                      key={ag.id}
                      title={`${ag.name}: ${tok.toLocaleString('en-US')} tokens`}
                      style={{
                        flex: 1,
                        height: `${Math.max(12, (tok / maxAgentTok) * 100)}%`,
                        borderRadius: '4px 4px 2px 2px',
                        background: ag.has_active_lease ? '#10b981' : 'rgba(56, 189, 248, 0.78)',
                        transition: 'height 0.3s ease',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-soft)', marginBottom: '6px' }}>
              PHÂN BỔ THEO MODEL (STATE.DB)
            </div>
            {stats.model_breakdown.length === 0 ? (
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Chưa có dữ liệu model.</div>
            ) : (
              stats.model_breakdown.map((m) => (
                <div key={m.model} className="event-row">
                  <div className="event-row-head">
                    <span className="mono" style={{ fontWeight: 600, color: '#0ea5e9' }}>
                      {m.model}
                    </span>
                    <span>{m.sessions} sessions</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px' }}>
                    <span>Tool calls: <strong>{m.tool_calls.toLocaleString('en-US')}</strong></span>
                    <span className="mono" style={{ fontWeight: 700, color: '#10b981' }}>
                      {formatCompactTokens(m.total_tokens)} tok
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : activeTab === 'procs' ? (
          <div>
            {processes.length === 0 ? (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '16px' }}>
                Không có background process nào trong processes.json.
              </div>
            ) : (
              processes.map((proc) => (
                <div key={proc.session_id} className="event-row">
                  <div className="event-row-head">
                    <span className="mono" style={{ color: '#10b981', fontWeight: 600 }}>
                      PID {proc.pid}
                    </span>
                    <span>{formatRelativeTime(proc.started_at)}</span>
                  </div>
                  <div className="mono" style={{ fontSize: '11px', wordBreak: 'break-all' }}>
                    {proc.command}
                  </div>
                  {proc.cwd && (
                    <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>
                      {proc.cwd}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        ) : (
          <div>
            <input
              type="text"
              className="search-box"
              placeholder="Lọc logs theo tool, session..."
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
              style={{ marginBottom: '8px' }}
            />
            {filteredEvents.length === 0 ? (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '16px' }}>
                Không có log khớp bộ lọc.
              </div>
            ) : (
              filteredEvents.map((ev, idx) => {
                const badgeColor =
                  ev.kind === 'tool'
                    ? '#d97706'
                    : ev.kind === 'api_call'
                      ? '#0284c7'
                      : ev.kind === 'cron'
                        ? '#059669'
                        : '#6366f1';
                return (
                  <div key={idx} className="event-row">
                    <div className="event-row-head">
                      <span className="mono" style={{ color: badgeColor, fontWeight: 600 }}>
                        {ev.kind.toUpperCase()}
                      </span>
                      <span className="mono">{ev.timestamp.slice(11) || ev.timestamp}</span>
                    </div>
                    <div style={{ fontSize: '11px', lineHeight: 1.35 }}>
                      {ev.summary}
                    </div>
                    {ev.session_id && (
                      <div className="mono" style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        session: {ev.session_id}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
