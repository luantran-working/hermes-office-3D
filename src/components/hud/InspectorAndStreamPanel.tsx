import { useState } from 'react';
import { Activity, Bot, Terminal, Layers, TrendingUp, X } from 'lucide-react';
import { AgentNode, LiveLogEvent, ProcessInfo, RevenueMetrics } from '../../types/hermes';
import {
  formatCompactTokens,
  formatRelativeTime,
  getStatusMeta,
} from '../../utils/labLayout';

interface InspectorAndStreamPanelProps {
  selectedAgent: AgentNode | null;
  events: LiveLogEvent[];
  processes: ProcessInfo[];
  revenue: RevenueMetrics;
  onClearSelection: () => void;
  onFocusRevenueBoard: () => void;
}

export function InspectorAndStreamPanel({
  selectedAgent,
  events,
  processes,
  revenue,
  onClearSelection,
  onFocusRevenueBoard,
}: InspectorAndStreamPanelProps) {
  const [tab, setTab] = useState<'inspector' | 'revenue' | 'stream' | 'procs'>('revenue');
  const [logQuery, setLogQuery] = useState('');
  const activeTab = !selectedAgent && tab === 'inspector' ? 'revenue' : tab;

  const filteredEvents = events.filter((ev) => {
    if (!logQuery.trim()) return true;
    const q = logQuery.toLowerCase();
    return (
      ev.summary.toLowerCase().includes(q) ||
      ev.kind.toLowerCase().includes(q) ||
      (ev.session_id ?? '').toLowerCase().includes(q)
    );
  });

  const maxHourly = Math.max(...revenue.hourlySeries, 1);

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
            className={`btn ${activeTab === 'revenue' ? 'active' : ''}`}
            style={{ padding: '4px 8px', fontSize: '11px' }}
            onClick={() => setTab('revenue')}
          >
            <TrendingUp size={12} /> Doanh số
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
        ) : activeTab === 'revenue' ? (
          <div>
            <div className="event-row" style={{ padding: '12px', marginBottom: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  DOANH SỐ HÔM NAY (LIVE)
                </span>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '3px 8px', fontSize: '10.5px' }}
                  onClick={onFocusRevenueBoard}
                >
                  Zoom bảng 3D
                </button>
              </div>
              <div
                className="mono"
                style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '6px' }}
              >
                {revenue.todayRevenueVnd.toLocaleString('vi-VN')} ₫
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-soft)', marginTop: '4px' }}>
                Đơn chốt: <strong>{revenue.ordersCompleted}</strong> · Tỷ lệ:{' '}
                <strong>{revenue.conversionRate.toFixed(1)}%</strong> · TB/đơn:{' '}
                <strong className="mono">{revenue.avgTicketVnd.toLocaleString('vi-VN')}₫</strong>
              </div>
            </div>

            {/* Mini Bar Chart */}
            <div className="event-row" style={{ padding: '10px 12px', marginBottom: '10px' }}>
              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '8px' }}>
                TĂNG TRƯỞNG THEO GIỜ (TRIỆU ₫)
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: '5px', height: '64px' }}>
                {revenue.hourlySeries.map((val, idx) => (
                  <div
                    key={idx}
                    title={`${val}M ₫`}
                    style={{
                      flex: 1,
                      height: `${Math.max(14, (val / maxHourly) * 100)}%`,
                      borderRadius: '4px 4px 2px 2px',
                      background:
                        idx === revenue.hourlySeries.length - 1
                          ? '#10b981'
                          : 'rgba(56, 189, 248, 0.75)',
                      transition: 'height 0.3s ease',
                    }}
                  />
                ))}
              </div>
            </div>

            <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-soft)', marginBottom: '6px' }}>
              ĐƠN HÀNG / TASK VỪA CHỐT
            </div>
            {revenue.recentSales.map((sale) => (
              <div key={sale.id} className="event-row">
                <div className="event-row-head">
                  <span className="mono" style={{ fontWeight: 600, color: '#0ea5e9' }}>
                    {sale.id} · {sale.agentName}
                  </span>
                  <span className="mono">{sale.time}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '11.5px', fontWeight: 500 }}>{sale.item}</span>
                  <span className="mono" style={{ fontWeight: 700, color: '#10b981', flexShrink: 0 }}>
                    +{sale.amountVnd.toLocaleString('vi-VN')}₫
                  </span>
                </div>
              </div>
            ))}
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
