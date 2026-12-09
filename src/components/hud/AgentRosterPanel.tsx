import { memo, useMemo, useState } from 'react';
import { AlertTriangle, Cpu, EyeOff, Plus, Users, Wrench } from 'lucide-react';
import { AgentNode } from '../../types/hermes';
import { getTranslations, Language } from '../../utils/i18n';
import { formatCompactTokens, formatRelativeTime, getStatusMeta } from '../../utils/labLayout';

interface AgentRosterPanelProps {
  agents: AgentNode[];
  selectedAgentId: string | null;
  maxDesks: 8 | 12 | 20;
  hideIdle: boolean;
  projectFilter: string | null;
  lang: Language;
  onChangeMaxDesks: (n: 8 | 12 | 20) => void;
  onToggleHideIdle: () => void;
  onChangeProjectFilter: (project: string | null) => void;
  onOpenNewModal: () => void;
  onSelectAgent: (id: string) => void;
}

type FilterMode = 'all' | 'active' | 'idle';

export const AgentRosterPanel = memo(function AgentRosterPanel({
  agents,
  selectedAgentId,
  maxDesks,
  hideIdle,
  projectFilter,
  lang,
  onChangeMaxDesks,
  onToggleHideIdle,
  onChangeProjectFilter,
  onOpenNewModal,
  onSelectAgent,
}: AgentRosterPanelProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const tr = getTranslations(lang);

  const projectNames = useMemo(() => {
    const set = new Set<string>();
    for (const a of agents) {
      if (a.project_name) set.add(a.project_name);
    }
    return Array.from(set);
  }, [agents]);

  const filteredAgents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents.filter((a) => {
      if (projectFilter && a.project_name !== projectFilter) return false;
      const isActive =
        a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working';
      if (filter === 'active' && !isActive) return false;
      if (filter === 'idle' && isActive) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.model.toLowerCase().includes(q) ||
        a.channel.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        (a.project_name ?? '').toLowerCase().includes(q)
      );
    });
  }, [agents, query, filter, projectFilter]);

  return (
    <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div
        className="panel-header"
        style={{ gap: '6px', padding: '8px 10px', flexWrap: 'nowrap' }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap',
            fontSize: '11.5px',
            minWidth: 0,
          }}
        >
          <Users size={13} color="#0ea5e9" style={{ flexShrink: 0 }} />
          {tr.agentsTitle(filteredAgents.length, agents.length)}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          <button
            type="button"
            className={`btn ${hideIdle ? 'active' : ''}`}
            style={{ padding: '3px 7px', fontSize: '10.5px', whiteSpace: 'nowrap' }}
            onClick={onToggleHideIdle}
            title={tr.tipHideIdle}
          >
            <EyeOff size={10} /> {tr.hideIdle}
          </button>
          <button
            type="button"
            className="btn mono"
            style={{ padding: '3px 7px', fontSize: '10.5px', whiteSpace: 'nowrap' }}
            onClick={() => {
              const next = maxDesks === 8 ? 12 : maxDesks === 12 ? 20 : 8;
              onChangeMaxDesks(next);
            }}
            title={tr.tipMaxDesks}
          >
            {tr.desksUnit(maxDesks)}
          </button>
        </div>
      </div>

      {/* Search + New + Status/Project Filters */}
      <div style={{ padding: '8px 10px 4px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ display: 'flex', gap: '5px' }}>
          <input
            type="text"
            className="search-box"
            placeholder={tr.searchAgents}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button
            type="button"
            className="btn active"
            style={{ padding: '5px 9px', fontSize: '11px', flexShrink: 0 }}
            onClick={onOpenNewModal}
            title={tr.newModalTitle}
          >
            <Plus size={12} /> {tr.newTaskBtn}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '5px' }}>
          {(
            [
              ['all', tr.filterAll],
              ['active', tr.filterActive],
              ['idle', tr.filterIdle],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn ${filter === key ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center', padding: '4px 6px', fontSize: '11px' }}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {projectNames.length > 0 && (
          <select
            className="search-box"
            value={projectFilter ?? ''}
            onChange={(e) => onChangeProjectFilter(e.target.value || null)}
            style={{ padding: '4px 8px', fontSize: '11px' }}
          >
            <option value="">{tr.allProjects}</option>
            {projectNames.map((pn) => (
              <option key={pn} value={pn}>
                {pn}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="scroll-area">
        {filteredAgents.length === 0 ? (
          <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
            {tr.noMatchingAgents}
          </div>
        ) : (
          filteredAgents.map((agent) => {
            const meta = getStatusMeta(agent.status, lang);
            const isSelected = agent.id === selectedAgentId;
            return (
              <button
                key={agent.id}
                type="button"
                className={`agent-card ${isSelected ? 'selected' : ''}`}
                style={{
                  borderColor: agent.has_error && !isSelected ? 'rgba(239,68,68,0.55)' : undefined,
                }}
                onClick={() => onSelectAgent(agent.id)}
              >
                <div className="agent-card-top">
                  <span className="agent-card-name" style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    {agent.has_error && <AlertTriangle size={12} color="#ef4444" style={{ flexShrink: 0 }} />}
                    {agent.name}
                  </span>
                  <span
                    className="pill"
                    style={{
                      padding: '2px 7px',
                      fontSize: '10px',
                      color: meta.color,
                      background: meta.badgeBg,
                      borderColor: 'transparent',
                      flexShrink: 0,
                    }}
                  >
                    <span
                      className={`status-dot ${agent.has_active_lease ? 'pulse' : ''}`}
                      style={{ background: meta.color, width: '6px', height: '6px' }}
                    />
                    {meta.label}
                  </span>
                </div>

                <div className="agent-card-meta">
                  <span className="mono" style={{ fontSize: '10px' }}>
                    {agent.channel} · {agent.model.split('/').pop()}
                  </span>
                  <span>{formatRelativeTime(agent.last_activity_at, lang)}</span>
                </div>

                <div className="agent-card-thought">
                  {agent.current_tool ? (
                    <span style={{ color: '#d97706', marginRight: '5px', fontWeight: 600 }} className="mono">
                      [{agent.current_tool}]
                    </span>
                  ) : null}
                  {agent.current_thought}
                </div>

                <div
                  className="mono"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    marginTop: '6px',
                    fontSize: '10px',
                    color: 'var(--text-muted)',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                    <Cpu size={11} /> {formatCompactTokens(agent.input_tokens + agent.output_tokens)} tok
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                    <Wrench size={11} /> {agent.tool_call_count} tools
                  </span>
                  {agent.project_name && (
                    <span
                      style={{
                        color: agent.project_color || '#38bdf8',
                        fontWeight: 600,
                      }}
                    >
                      #{agent.project_name}
                    </span>
                  )}
                  {agent.parent_session_id && (
                    <span style={{ color: '#818cf8' }}>↳ child</span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
});
