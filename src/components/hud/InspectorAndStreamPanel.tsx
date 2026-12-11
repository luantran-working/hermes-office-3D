import { memo, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Activity,
  AlertTriangle,
  Bot,
  CalendarClock,
  Check,
  Cpu,
  DollarSign,
  Download,
  FolderOpen,
  GitBranch,
  Layers,
  MessageCircle,
  Pause,
  Play,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  AgentNode,
  CronJobInfo,
  DelegationInfo,
  ErrorAlert,
  HostMetrics,
  KanbanTask,
  LiveLogEvent,
  ProcessInfo,
  SystemStats,
} from '../../types/hermes';
import {
  apiDeleteKanbanTask,
  apiKillProcess,
  apiReadProcessLog,
  apiToggleCronJob,
  apiTriggerCronJob,
  apiUpdateKanbanStatus,
} from '../../utils/hermesApi';
import { exportAgentMarkdownReport } from '../../utils/exportSessionReport';
import type { DataMode } from '../../utils/snapshotSource';
import { getTranslations, Language } from '../../utils/i18n';
import {
  formatCompactTokens,
  formatRelativeTime,
  getStatusMeta,
} from '../../utils/labLayout';
import { TokenCounter } from './TokenCounter';
import { ChatLaunchRequest, SessionChatPanel } from './SessionChatPanel';

function estimateUsdPerMillion(model: string): number {
  const m = model.toLowerCase();
  if (m.includes('opus')) return 15.0;
  if (m.includes('sonnet') || m.includes('claude')) return 3.6;
  if (m.includes('gpt-5') || m.includes('o3') || m.includes('o1')) return 4.5;
  if (m.includes('gpt-4o') || m.includes('gpt-4')) return 2.8;
  if (m.includes('gemini') && m.includes('pro')) return 1.5;
  if (m.includes('gemini') && m.includes('flash')) return 0.15;
  if (m.includes('deepseek')) return 0.28;
  if (m.includes('qwen') || m.includes('llama') || m.includes('mistral')) return 0.22;
  return 1.0;
}

interface InspectorAndStreamPanelProps {
  selectedAgent: AgentNode | null;
  agents: AgentNode[];
  events: LiveLogEvent[];
  errors: ErrorAlert[];
  processes: ProcessInfo[];
  kanbanTasks: KanbanTask[];
  cronJobs: CronJobInfo[];
  stats: SystemStats;
  hostMetrics?: HostMetrics;
  delegations?: DelegationInfo[];
  lang: Language;
  dataMode?: DataMode;
  tokensPerSec?: number;
  requestedTab?: 'inspector' | 'chat' | 'telemetry' | 'board' | 'tree' | 'stream' | 'procs' | null;
  launchRequest?: ChatLaunchRequest | null;
  onConsumeRequestedTab?: () => void;
  onConsumeLaunchRequest?: () => void;
  onClearSelection: () => void;
  onSelectAgent?: (id: string) => void;
  onFocusTelemetryBoard: () => void;
  onFocusCronStation: () => void;
  onFocusKanbanBoard?: () => void;
  onRefresh: () => void;
  onToast?: (msg: string) => void;
  commandsAvailable?: boolean;
}

export const InspectorAndStreamPanel = memo(function InspectorAndStreamPanel({
  selectedAgent,
  agents,
  events,
  errors,
  processes,
  kanbanTasks,
  cronJobs,
  stats,
  hostMetrics,
  delegations = [],
  lang,
  dataMode = 'tauri',
  tokensPerSec = 0,
  requestedTab,
  launchRequest,
  onConsumeRequestedTab,
  onConsumeLaunchRequest,
  onClearSelection,
  onSelectAgent,
  onFocusTelemetryBoard,
  onFocusCronStation,
  onFocusKanbanBoard,
  onRefresh,
  onToast,
  commandsAvailable = true,
}: InspectorAndStreamPanelProps) {
  const [tab, setTab] = useState<'inspector' | 'chat' | 'telemetry' | 'board' | 'tree' | 'stream' | 'procs'>('telemetry');
  const [rateHistory, setRateHistory] = useState<number[]>(() => Array(24).fill(0));

  useEffect(() => {
    setRateHistory((prev) => [...prev.slice(-23), tokensPerSec]);
  }, [tokensPerSec]);

  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab);
      onConsumeRequestedTab?.();
    }
  }, [requestedTab, onConsumeRequestedTab]);
  const [logMode, setLogMode] = useState<'agent' | 'errors'>('agent');
  const [logQuery, setLogQuery] = useState('');
  const [procStdout, setProcStdout] = useState<{ sessionId: string; content: string } | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const tr = getTranslations(lang);
  const activeTab = !selectedAgent && tab === 'inspector' ? 'telemetry' : tab;

  const filteredEvents = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter((ev) => {
      return (
        ev.summary.toLowerCase().includes(q) ||
        ev.kind.toLowerCase().includes(q) ||
        (ev.session_id ?? '').toLowerCase().includes(q)
      );
    });
  }, [events, logQuery]);

  const filteredErrors = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    if (!q) return errors;
    return errors.filter((er) => {
      return (
        er.summary.toLowerCase().includes(q) ||
        (er.session_id ?? '').toLowerCase().includes(q)
      );
    });
  }, [errors, logQuery]);

  const totalTokens = useMemo(
    () => stats.total_input_tokens + stats.total_output_tokens + stats.in_flight_tokens,
    [stats]
  );
  // The big total animates inside the leaf <TokenCounter/> (t_4afcbdb9), so
  // this panel only re-renders on snapshot/prop changes — never on
  // animation frames. tokensPerSec prop (snapshot cadence) drives the sparkline.
  const cacheRate =
    stats.total_input_tokens > 0
      ? Math.min(100, (stats.total_cache_read_tokens / stats.total_input_tokens) * 100)
      : 0;
  const estimatedTotalUsd = useMemo(() => {
    if (stats.model_breakdown.length === 0) {
      return (totalTokens / 1_000_000) * 1.0;
    }
    const cacheDiscount = Math.max(0.4, 1 - (cacheRate / 100) * 0.55);
    return stats.model_breakdown.reduce((sum, m) => {
      return sum + (m.total_tokens / 1_000_000) * estimateUsdPerMillion(m.model) * cacheDiscount;
    }, 0);
  }, [stats.model_breakdown, totalTokens, cacheRate]);
  const topAgents = useMemo(() => agents.slice(0, 8), [agents]);
  const maxAgentTok = useMemo(
    () => Math.max(...topAgents.map((a) => a.input_tokens + a.output_tokens), 1),
    [topAgents]
  );

  /** Cap stream-tab lists so a long session can't mount thousands of rows (t_b616237a). */
  const EVENT_RENDER_LIMIT = 200;
  const [eventLimit, setEventLimit] = useState(EVENT_RENDER_LIMIT);
  useEffect(() => {
    setEventLimit(EVENT_RENDER_LIMIT);
  }, [logQuery, logMode]);
  const visibleEvents = useMemo(
    () =>
      filteredEvents.length > eventLimit
        ? filteredEvents.slice(filteredEvents.length - eventLimit)
        : filteredEvents,
    [filteredEvents, eventLimit]
  );
  const visibleErrors = useMemo(
    () =>
      filteredErrors.length > eventLimit
        ? filteredErrors.slice(filteredErrors.length - eventLimit)
        : filteredErrors,
    [filteredErrors, eventLimit]
  );

  const sparkPoints = useMemo(() => {
    const maxVal = Math.max(10, ...rateHistory);
    return rateHistory
      .map((v, idx) => {
        const x = (idx / Math.max(1, rateHistory.length - 1)) * 220;
        const y = 30 - (v / maxVal) * 26;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [rateHistory]);

  const handleOpenDir = (path: string) => {
    invoke('open_directory', { path })
      .then(() => setActionMsg(`Opened: ${path}`))
      .catch((e) => setActionMsg(`Error: ${String(e)}`));
  };

  const handleViewProcLog = (sessionId: string) => {
    if (procStdout?.sessionId === sessionId) {
      setProcStdout(null);
      return;
    }
    apiReadProcessLog(sessionId, dataMode)
      .then((content) => setProcStdout({ sessionId, content }))
      .catch((e) => setProcStdout({ sessionId, content: String(e) }));
  };

  const handleKillProc = (pid: number) => {
    apiKillProcess(pid, dataMode)
      .then(() => {
        setActionMsg(`Stopped PID ${pid}`);
        onRefresh();
      })
      .catch((e) => setActionMsg(`Failed PID ${pid}: ${String(e)}`));
  };

  const handleRunCron = (jobId: string) => {
    apiTriggerCronJob(jobId, dataMode)
      .then((msg) => {
        setActionMsg(msg);
        onRefresh();
      })
      .catch((e) => setActionMsg(`Cron error: ${String(e)}`));
  };

  const handleToggleCron = (jobId: string, enabled: boolean) => {
    apiToggleCronJob(jobId, enabled, dataMode)
      .then(() => onRefresh())
      .catch((e) => setActionMsg(`Cron toggle error: ${String(e)}`));
  };

  const handleKanbanStatus = (
    taskId: string,
    status: 'todo' | 'in_progress' | 'done' | 'blocked'
  ) => {
    apiUpdateKanbanStatus(taskId, status, dataMode)
      .then(() => onRefresh())
      .catch((e) => setActionMsg(`Kanban error: ${String(e)}`));
  };

  const handleKanbanDelete = (taskId: string) => {
    apiDeleteKanbanTask(taskId, dataMode)
      .then(() => onRefresh())
      .catch((e) => setActionMsg(`Kanban delete error: ${String(e)}`));
  };

  const handleExportReport = (agent: AgentNode) => {
    exportAgentMarkdownReport(agent, dataMode)
      .then((saved) => {
        const msg = `Exported: ${saved}`;
        setActionMsg(msg);
        onToast?.(msg);
      })
      .catch((e) => setActionMsg(`Export error: ${String(e)}`));
  };

  // Build parent -> sub-agents hierarchy for Delegation Tree tab
  const treeHierarchy = useMemo(() => {
    const byId = new Map(agents.map((a) => [a.id, a]));
    const childrenMap = new Map<string, AgentNode[]>();
    const roots: AgentNode[] = [];
    for (const ag of agents) {
      if (ag.parent_session_id && byId.has(ag.parent_session_id)) {
        const list = childrenMap.get(ag.parent_session_id) ?? [];
        list.push(ag);
        childrenMap.set(ag.parent_session_id, list);
      } else {
        roots.push(ag);
      }
    }
    return { roots, childrenMap };
  }, [agents]);

  return (
    <div
      className="glass-panel"
      style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
    >
      <div
        className="panel-header"
        style={{ padding: '7px 9px', gap: '6px', flexWrap: 'nowrap' }}
      >
        <div
          className="segmented-group"
          style={{
            flex: 1,
            minWidth: 0,
            justifyContent: 'space-between',
            overflow: 'hidden',
          }}
        >
          {selectedAgent && (
            <button
              type="button"
              className={`seg-btn ${activeTab === 'inspector' ? 'active' : ''}`}
              style={{ padding: '4px 6px', fontSize: '10.5px', textTransform: 'none' }}
              onClick={() => setTab('inspector')}
            >
              <Bot size={11} /> {tr.tabFlow}
            </button>
          )}
          <button
            type="button"
            className={`seg-btn ${activeTab === 'chat' ? 'active' : ''}`}
            style={{ padding: '4px 6px', fontSize: '10.5px', textTransform: 'none' }}
            onClick={() => setTab('chat')}
          >
            <MessageCircle size={11} /> {tr.tabChat}
          </button>
          <button
            type="button"
            className={`seg-btn ${activeTab === 'telemetry' ? 'active' : ''}`}
            style={{ padding: '4px 6px', fontSize: '10.5px', textTransform: 'none' }}
            onClick={() => setTab('telemetry')}
          >
            <Cpu size={11} /> {tr.tabTokens}
          </button>
          <button
            type="button"
            className={`seg-btn ${activeTab === 'board' ? 'active' : ''}`}
            style={{ padding: '4px 6px', fontSize: '10.5px', textTransform: 'none' }}
            onClick={() => setTab('board')}
          >
            <CalendarClock size={11} /> {tr.tabBoard}
          </button>
          <button
            type="button"
            className={`seg-btn ${activeTab === 'tree' ? 'active' : ''}`}
            style={{ padding: '4px 6px', fontSize: '10.5px', textTransform: 'none' }}
            onClick={() => setTab('tree')}
            title="Multi-Agent Delegation Tree"
          >
            <GitBranch size={11} /> Tree
          </button>
          <button
            type="button"
            className={`seg-btn ${activeTab === 'stream' ? 'active' : ''}`}
            style={{ padding: '4px 6px', fontSize: '10.5px', textTransform: 'none' }}
            onClick={() => setTab('stream')}
          >
            <Activity size={11} /> {tr.tabLogs}
            {errors.length > 0 && (
              <span style={{ color: '#ef4444', fontWeight: 700 }}>{errors.length}</span>
            )}
          </button>
          <button
            type="button"
            className={`seg-btn ${activeTab === 'procs' ? 'active' : ''}`}
            style={{ padding: '4px 6px', fontSize: '10.5px', textTransform: 'none' }}
            onClick={() => setTab('procs')}
          >
            <Terminal size={11} /> {tr.tabProcs} {processes.length}
          </button>
        </div>

        {selectedAgent && (
          <button
            type="button"
            className="icon-btn"
            style={{ width: '26px', height: '26px', minWidth: '26px', flexShrink: 0 }}
            onClick={onClearSelection}
            title={tr.tipClearSelection}
          >
            <X size={12} />
          </button>
        )}
      </div>

      {actionMsg && (
        <div
          style={{
            padding: '5px 12px',
            fontSize: '11px',
            background: 'rgba(14, 165, 233, 0.14)',
            borderBottom: '1px solid var(--panel-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {actionMsg}
          </span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ×
          </button>
        </div>
      )}

      {activeTab === 'chat' ? (
        <SessionChatPanel
          selectedAgent={selectedAgent}
          lang={lang}
          dataMode={dataMode}
          launchRequest={launchRequest}
          onConsumeLaunchRequest={onConsumeLaunchRequest}
          onRefresh={onRefresh}
          commandsAvailable={commandsAvailable}
        />
      ) : (
      <div className="scroll-area" style={{ padding: '10px 12px' }}>
        {activeTab === 'inspector' && selectedAgent ? (
          <div>
            <div style={{ marginBottom: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ fontSize: '14px', fontWeight: 700 }}>{selectedAgent.name}</div>
                <span
                  className="pill"
                  style={{
                    color: getStatusMeta(selectedAgent.status, lang).color,
                    background: getStatusMeta(selectedAgent.status, lang).badgeBg,
                    borderColor: 'transparent',
                  }}
                >
                  {getStatusMeta(selectedAgent.status, lang).label}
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
              <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn active"
                  style={{ fontSize: '11px', padding: '4px 9px' }}
                  onClick={() => setTab('chat')}
                >
                  <MessageCircle size={12} /> {tr.tabChat}
                </button>
                {selectedAgent.cwd && (
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: '11px', padding: '4px 8px' }}
                    onClick={() => handleOpenDir(selectedAgent.cwd!)}
                  >
                    <FolderOpen size={12} color="#38bdf8" /> {tr.openWorkingDir}
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  style={{ fontSize: '11px', padding: '4px 8px' }}
                  onClick={() => handleExportReport(selectedAgent)}
                >
                  <Download size={12} color="#10b981" /> Export .md
                </button>
              </div>
            </div>

            {selectedAgent.last_error && (
              <div
                className="event-row"
                style={{
                  borderColor: 'rgba(239, 68, 68, 0.55)',
                  background: 'rgba(239, 68, 68, 0.12)',
                  marginBottom: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#ef4444', fontWeight: 700, fontSize: '11px' }}>
                  <AlertTriangle size={12} /> {tr.recentErrorAlert}
                </div>
                <div className="mono" style={{ fontSize: '10.5px', marginTop: '4px', lineHeight: 1.35 }}>
                  {selectedAgent.last_error}
                </div>
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                marginBottom: '12px',
              }}
            >
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{tr.labelModel}</div>
                <div className="mono" style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px' }}>
                  {selectedAgent.model}
                </div>
              </div>
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{tr.labelRoleChannel}</div>
                <div style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px' }}>
                  {selectedAgent.role} ({selectedAgent.channel})
                </div>
              </div>
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{tr.labelTokensInOut}</div>
                <div className="mono" style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px' }}>
                  {formatCompactTokens(selectedAgent.input_tokens)} /{' '}
                  {formatCompactTokens(selectedAgent.output_tokens)}
                </div>
              </div>
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{tr.labelLastActivity}</div>
                <div style={{ fontSize: '11px', fontWeight: 600, marginTop: '2px' }}>
                  {formatRelativeTime(selectedAgent.last_activity_at, lang)}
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
                  <Terminal size={12} /> {tr.runningProcesses}
                </div>
                {selectedAgent.active_processes.map((proc) => (
                  <div key={proc.session_id} className="event-row">
                    <div className="mono" style={{ fontSize: '10.5px', fontWeight: 600 }}>
                      PID {proc.pid}: {proc.command}
                    </div>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                      {proc.has_output_log && (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '3px 7px', fontSize: '10px' }}
                          onClick={() => handleViewProcLog(proc.session_id)}
                        >
                          {tr.viewStdout}
                        </button>
                      )}
                      {proc.cwd && (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '3px 7px', fontSize: '10px' }}
                          onClick={() => handleOpenDir(proc.cwd)}
                        >
                          {tr.openFolder}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '3px 7px', fontSize: '10px', color: '#ef4444' }}
                        onClick={() => handleKillProc(proc.pid)}
                      >
                        <Square size={10} /> {tr.stopPid}
                      </button>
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
              <Layers size={12} color="#0ea5e9" /> {tr.recentExecutionFlow}
            </div>
            {selectedAgent.recent_steps.length === 0 ? (
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {tr.noStepsYet}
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
                    <span>{formatRelativeTime(step.timestamp, lang)}</span>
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
                  {tr.systemTotalTokens}
                </span>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '3px 8px', fontSize: '10.5px' }}
                  onClick={onFocusTelemetryBoard}
                >
                  {tr.zoom3dBoard}
                </button>
              </div>
              <div
                className="mono"
                style={{ fontSize: '22px', fontWeight: 800, color: '#0ea5e9', marginTop: '6px' }}
              >
                <TokenCounter
                  value={totalTokens}
                  style={{ fontSize: '22px', fontWeight: 800, color: '#0ea5e9', marginTop: '6px' }}
                />
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-soft)', marginTop: '4px' }}>
                In: <strong className="mono">{formatCompactTokens(stats.total_input_tokens)}</strong> · Out:{' '}
                <strong className="mono">{formatCompactTokens(stats.total_output_tokens)}</strong> · Cache:{' '}
                <strong style={{ color: '#10b981' }}>{cacheRate.toFixed(1)}%</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', paddingTop: '6px', borderTop: '1px solid var(--panel-border)' }}>
                <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <DollarSign size={11} color="#10b981" /> {tr.estimatedCostLabel}
                </span>
                <span className="mono" style={{ fontSize: '12.5px', fontWeight: 700, color: '#10b981' }}>
                  ${estimatedTotalUsd.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Live Throughput Sparkline */}
            <div className="event-row" style={{ padding: '8px 12px', marginBottom: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {tr.liveThroughputLabel}
                </span>
                <span className="mono" style={{ fontSize: '11px', color: '#38bdf8', fontWeight: 700 }}>
                  {tokensPerSec > 0 ? `+${tokensPerSec}/s` : '0/s'}
                </span>
              </div>
              <svg viewBox="0 0 220 32" style={{ width: '100%', height: '32px', display: 'block' }}>
                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={sparkPoints}
                />
              </svg>
            </div>

            {hostMetrics && hostMetrics.mem_total_mb > 0 && (
              <div className="event-row" style={{ padding: '8px 12px', marginBottom: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', marginBottom: '4px' }}>
                  <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{tr.hostCpuRam}</span>
                  <span className="mono" style={{ fontWeight: 700, color: hostMetrics.cpu_percent > 85 ? '#ef4444' : '#10b981' }}>
                    {hostMetrics.cpu_percent.toFixed(1)}% CPU · {hostMetrics.mem_percent.toFixed(0)}% RAM
                  </span>
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }} className="mono">
                  {(hostMetrics.mem_used_mb / 1024).toFixed(1)} GB / {(hostMetrics.mem_total_mb / 1024).toFixed(1)} GB Physical Memory
                </div>
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                marginBottom: '10px',
              }}
            >
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{tr.last24h}</div>
                <div className="mono" style={{ fontSize: '12px', fontWeight: 700, color: '#10b981', marginTop: '2px' }}>
                  {formatCompactTokens(stats.today_tokens)} tok
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                  {stats.today_tool_calls.toLocaleString('en-US')} tools
                </div>
              </div>
              <div className="event-row" style={{ margin: 0 }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{tr.totalSessionsTools}</div>
                <div className="mono" style={{ fontSize: '12px', fontWeight: 700, marginTop: '2px' }}>
                  {stats.total_sessions} sessions
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                  {stats.total_tool_calls.toLocaleString('en-US')} tools · {stats.total_messages.toLocaleString('en-US')} msgs
                </div>
              </div>
            </div>

            <div className="event-row" style={{ padding: '10px 12px', marginBottom: '10px' }}>
              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '8px' }}>
                {tr.tokensByRecentAgent}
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
                        background: ag.has_error
                          ? '#ef4444'
                          : ag.has_active_lease
                            ? '#10b981'
                            : 'rgba(56, 189, 248, 0.78)',
                        transition: 'height 0.3s ease',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-soft)', marginBottom: '6px' }}>
              {tr.modelDistribution}
            </div>
            {stats.model_breakdown.length === 0 ? (
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{tr.noModelData}</div>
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
        ) : activeTab === 'board' ? (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#10b981' }}>
                {tr.cronDispatch(cronJobs.length)}
              </span>
              <button
                type="button"
                className="btn"
                style={{ padding: '2px 7px', fontSize: '10px' }}
                onClick={onFocusCronStation}
              >
                {tr.zoomCronStation}
              </button>
            </div>
            {cronJobs.length === 0 ? (
              <div className="event-row" style={{ color: 'var(--text-muted)' }}>{tr.noCronJobs}</div>
            ) : (
              cronJobs.map((job) => (
                <div key={job.id} className="event-row">
                  <div className="event-row-head">
                    <span className="mono" style={{ color: job.enabled ? '#10b981' : '#64748b', fontWeight: 600 }}>
                      {job.schedule_display}
                    </span>
                    <span className="mono">{job.last_status || job.state}</span>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '11.5px' }}>{job.name}</div>
                  {job.next_run_at && (
                    <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>
                      Next: {job.next_run_at.replace('T', ' ').slice(0, 16)}
                    </div>
                  )}
                  {commandsAvailable && (
                    <div style={{ display: 'flex', gap: '5px', marginTop: '6px' }}>
                      <button
                        type="button"
                        className="btn active"
                        style={{ padding: '2px 7px', fontSize: '10px' }}
                        onClick={() => handleRunCron(job.id)}
                      >
                        <Play size={10} /> {tr.cronRunNow}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '2px 7px', fontSize: '10px' }}
                        onClick={() => handleToggleCron(job.id, !job.enabled)}
                      >
                        {job.enabled ? <Pause size={10} /> : <Play size={10} />}
                        {job.enabled ? 'Pause' : 'Enable'}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '12px 0 6px' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#38bdf8' }}>
                {tr.kanbanTasks(kanbanTasks.length)}
              </span>
              {onFocusKanbanBoard && (
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '2px 7px', fontSize: '10px' }}
                  onClick={onFocusKanbanBoard}
                >
                  {tr.zoom3dBoard}
                </button>
              )}
            </div>
            {kanbanTasks.length === 0 ? (
              <div className="event-row" style={{ color: 'var(--text-muted)' }}>{tr.noKanbanTasks}</div>
            ) : (
              kanbanTasks.slice(0, 12).map((task) => (
                <div key={task.id} className="event-row">
                  <div className="event-row-head">
                    <span className="mono" style={{ color: '#0ea5e9', fontWeight: 600 }}>
                      {task.id}
                    </span>
                    <span
                      className="mono"
                      style={{
                        color:
                          task.status === 'done'
                            ? '#10b981'
                            : task.status === 'blocked'
                              ? '#ef4444'
                              : '#f59e0b',
                        fontWeight: 600,
                      }}
                    >
                      {task.status.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: '11.5px', lineHeight: 1.35 }}>{task.title}</div>
                  {task.last_failure_error && (
                    <div className="mono" style={{ fontSize: '10px', color: '#ef4444', marginTop: '3px' }}>
                      {task.last_failure_error}
                    </div>
                  )}
                  {commandsAvailable && (
                    <div style={{ display: 'flex', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
                      {task.status !== 'in_progress' && (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '2px 6px', fontSize: '10px' }}
                          onClick={() => handleKanbanStatus(task.id, 'in_progress')}
                        >
                          <Play size={9} /> Start
                        </button>
                      )}
                      {task.status !== 'done' && (
                        <button
                          type="button"
                          className="btn active"
                          style={{ padding: '2px 6px', fontSize: '10px' }}
                          onClick={() => handleKanbanStatus(task.id, 'done')}
                        >
                          <Check size={9} /> Done
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '2px 6px', fontSize: '10px', color: '#ef4444', marginLeft: 'auto' }}
                        onClick={() => handleKanbanDelete(task.id)}
                        title="Delete"
                      >
                        <Trash2 size={9} />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        ) : activeTab === 'tree' ? (
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#38bdf8', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <GitBranch size={12} /> Multi-Agent Hierarchy ({agents.length})
            </div>
            {treeHierarchy.roots.length === 0 ? (
              <div className="event-row" style={{ color: 'var(--text-muted)' }}>{tr.noMatchingAgents}</div>
            ) : (
              treeHierarchy.roots.map((root) => {
                const kids = treeHierarchy.childrenMap.get(root.id) ?? [];
                const rMeta = getStatusMeta(root.status, lang);
                return (
                  <div key={root.id} style={{ marginBottom: '8px' }}>
                    <div
                      className="event-row"
                      style={{
                        cursor: 'pointer',
                        marginBottom: kids.length > 0 ? '4px' : 0,
                        borderColor: selectedAgent?.id === root.id ? '#38bdf8' : undefined,
                      }}
                      onClick={() => onSelectAgent?.(root.id)}
                    >
                      <div className="event-row-head">
                        <span style={{ fontWeight: 700, fontSize: '12px' }}>{root.name}</span>
                        <span className="mono" style={{ fontSize: '10px', color: rMeta.color }}>
                          {rMeta.label} · {formatCompactTokens(root.input_tokens + root.output_tokens)}
                        </span>
                      </div>
                      <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                        {root.title}
                      </div>
                      {root.active_processes.map((p) => (
                        <div key={p.session_id} className="mono" style={{ fontSize: '9.5px', color: '#10b981', marginTop: '3px' }}>
                          ↳ PID {p.pid}: {p.command.slice(0, 42)}
                        </div>
                      ))}
                    </div>

                    {kids.length > 0 && (
                      <div style={{ marginLeft: '12px', paddingLeft: '8px', borderLeft: '2px solid rgba(56, 189, 248, 0.35)' }}>
                        {kids.map((child) => {
                          const cMeta = getStatusMeta(child.status, lang);
                          return (
                            <div
                              key={child.id}
                              className="event-row"
                              style={{
                                cursor: 'pointer',
                                borderColor: selectedAgent?.id === child.id ? '#38bdf8' : undefined,
                              }}
                              onClick={() => onSelectAgent?.(child.id)}
                            >
                              <div className="event-row-head">
                                <span style={{ fontWeight: 600, fontSize: '11.5px' }}>
                                  ↳ {child.name}
                                </span>
                                <span className="mono" style={{ fontSize: '10px', color: cMeta.color }}>
                                  {cMeta.label}
                                </span>
                              </div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                {child.title}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {delegations.length > 0 && (
              <>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#f59e0b', margin: '10px 0 6px' }}>
                  Delegations ({delegations.length})
                </div>
                {delegations.slice(0, 8).map((del) => (
                  <div key={del.delegation_id} className="event-row">
                    <div className="event-row-head">
                      <span className="mono" style={{ color: '#f59e0b', fontSize: '10px' }}>
                        {del.state.toUpperCase()}
                      </span>
                      <span>{formatRelativeTime(del.dispatched_at, lang)}</span>
                    </div>
                    <div style={{ fontSize: '11px' }}>{del.summary || del.delegation_id}</div>
                  </div>
                ))}
              </>
            )}
          </div>
        ) : activeTab === 'procs' ? (
          <div>
            {processes.length === 0 ? (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '16px' }}>
                {tr.noProcesses}
              </div>
            ) : (
              processes.map((proc) => (
                <div key={proc.session_id} className="event-row">
                  <div className="event-row-head">
                    <span className="mono" style={{ color: '#10b981', fontWeight: 600 }}>
                      PID {proc.pid}
                    </span>
                    <span>{formatRelativeTime(proc.started_at, lang)}</span>
                  </div>
                  <div className="mono" style={{ fontSize: '11px', wordBreak: 'break-all' }}>
                    {proc.command}
                  </div>
                  {proc.cwd && (
                    <div className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>
                      {proc.cwd}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '6px', marginTop: '7px', flexWrap: 'wrap' }}>
                    {proc.has_output_log && (
                      <button
                        type="button"
                        className={`btn ${procStdout?.sessionId === proc.session_id ? 'active' : ''}`}
                        style={{ padding: '3px 7px', fontSize: '10px' }}
                        onClick={() => handleViewProcLog(proc.session_id)}
                      >
                        <Terminal size={10} /> {procStdout?.sessionId === proc.session_id ? tr.hideStdout : tr.viewStdout}
                      </button>
                    )}
                    {proc.cwd && (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '3px 7px', fontSize: '10px' }}
                        onClick={() => handleOpenDir(proc.cwd)}
                      >
                        <FolderOpen size={10} /> {tr.openFolder}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '3px 7px', fontSize: '10px', color: '#ef4444' }}
                      onClick={() => handleKillProc(proc.pid)}
                    >
                      <Square size={10} /> {tr.stopPid}
                    </button>
                  </div>
                  {procStdout?.sessionId === proc.session_id && (
                    <pre
                      className="mono"
                      style={{
                        marginTop: '8px',
                        padding: '8px',
                        borderRadius: '6px',
                        background: '#020617',
                        color: '#cbd5e1',
                        fontSize: '10px',
                        maxHeight: '180px',
                        overflow: 'auto',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-all',
                      }}
                    >
                      {procStdout.content || '(empty log)'}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', gap: '5px', marginBottom: '8px' }}>
              <button
                type="button"
                className={`btn ${logMode === 'agent' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center', padding: '4px', fontSize: '11px' }}
                onClick={() => setLogMode('agent')}
              >
                agent.log ({events.length})
              </button>
              <button
                type="button"
                className={`btn ${logMode === 'errors' ? 'active' : ''}`}
                style={{
                  flex: 1,
                  justifyContent: 'center',
                  padding: '4px',
                  fontSize: '11px',
                  color: errors.length > 0 ? '#ef4444' : undefined,
                }}
                onClick={() => setLogMode('errors')}
              >
                errors.log ({errors.length})
              </button>
            </div>
            <input
              type="text"
              className="search-box"
              placeholder={tr.filterLogsPlaceholder}
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
              style={{ marginBottom: '8px' }}
            />
            {logMode === 'errors' ? (
              filteredErrors.length === 0 ? (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '16px' }}>
                  {tr.noMatchingErrors}
                </div>
              ) : (
                <>
                  {filteredErrors.length > visibleErrors.length && (
                    <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 8px' }}>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '3px 10px', fontSize: '10.5px' }}
                        onClick={() => setEventLimit((prev) => prev + EVENT_RENDER_LIMIT)}
                      >
                        {tr.loadOlderMessages(filteredErrors.length - visibleErrors.length)}
                      </button>
                    </div>
                  )}
                  {visibleErrors.map((er, idx) => (
                  <div
                    key={idx}
                    className="event-row"
                    style={{ borderColor: 'rgba(239, 68, 68, 0.4)' }}
                  >
                    <div className="event-row-head">
                      <span className="mono" style={{ color: '#ef4444', fontWeight: 700 }}>
                        {er.level}
                      </span>
                      <span className="mono">{er.timestamp.slice(11) || er.timestamp}</span>
                    </div>
                    <div style={{ fontSize: '11px', lineHeight: 1.35 }}>{er.summary}</div>
                    {er.session_id && (
                      <div className="mono" style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        session: {er.session_id}
                      </div>
                    )}
                  </div>
                ))
              }
                </>
              )
            ) : filteredEvents.length === 0 ? (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '16px' }}>
                {tr.noMatchingLogs}
              </div>
            ) : (
              <>
                {filteredEvents.length > visibleEvents.length && (
                  <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 8px' }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '3px 10px', fontSize: '10.5px' }}
                      onClick={() => setEventLimit((prev) => prev + EVENT_RENDER_LIMIT)}
                    >
                      {tr.loadOlderMessages(filteredEvents.length - visibleEvents.length)}
                    </button>
                  </div>
                )}
                {visibleEvents.map((ev, idx) => {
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
                    <div style={{ fontSize: '11px', lineHeight: 1.35 }}>{ev.summary}</div>
                    {ev.session_id && (
                      <div className="mono" style={{ fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        session: {ev.session_id}
                      </div>
                    )}
                  </div>
                );
              })}
              </>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
});
