import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { FolderOpen, MessageCircle, Terminal, X } from 'lucide-react';
import { AgentNode } from '../../types/hermes';
import { getTranslations, Language } from '../../utils/i18n';
import { formatCompactTokens, formatRelativeTime, getStatusMeta } from '../../utils/labLayout';

interface TerminalFocusModalProps {
  agent: AgentNode;
  lang: Language;
  onClose: () => void;
  onOpenChat: (agentId: string) => void;
}

export function TerminalFocusModal({
  agent,
  lang,
  onClose,
  onOpenChat,
}: TerminalFocusModalProps) {
  const tr = getTranslations(lang);
  const meta = getStatusMeta(agent.status, lang);
  const [liveStdout, setLiveStdout] = useState<string>('');
  const primaryProc = agent.active_processes.find((p) => p.has_output_log) ?? agent.active_processes[0];

  useEffect(() => {
    if (!primaryProc?.has_output_log) {
      setLiveStdout('');
      return;
    }
    const fetchLog = () => {
      invoke<string>('read_process_log', { sessionId: primaryProc.session_id })
        .then(setLiveStdout)
        .catch(() => {});
    };
    fetchLog();
    const id = window.setInterval(fetchLog, 1200);
    return () => window.clearInterval(id);
  }, [primaryProc?.session_id, primaryProc?.has_output_log]);

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog-modal"
        style={{ width: 'min(760px, 95vw)', maxHeight: '84vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <Terminal size={16} color="#38bdf8" />
            <span style={{ fontWeight: 700, fontSize: '14px' }}>{agent.name}</span>
            {agent.project_name && (
              <span
                className="pill mono"
                style={{
                  fontSize: '10px',
                  color: agent.project_color || '#38bdf8',
                  borderColor: 'var(--panel-border)',
                }}
              >
                {agent.project_name}
              </span>
            )}
            <span
              className="pill"
              style={{ color: meta.color, background: meta.badgeBg, borderColor: 'transparent' }}
            >
              {meta.label}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              className="btn active"
              style={{ padding: '4px 10px', fontSize: '11.5px' }}
              onClick={() => {
                onClose();
                onOpenChat(agent.id);
              }}
            >
              <MessageCircle size={12} /> {tr.tabChat}
            </button>
            {agent.cwd && (
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 9px', fontSize: '11.5px' }}
                onClick={() => {
                  void invoke('open_directory', { path: agent.cwd });
                }}
              >
                <FolderOpen size={12} /> {tr.openFolder}
              </button>
            )}
            <button type="button" className="icon-btn" onClick={onClose}>
              <X size={13} />
            </button>
          </div>
        </div>

        <div style={{ fontSize: '12px', color: 'var(--text-soft)' }}>
          {agent.title} · <span className="mono">{agent.model}</span> ·{' '}
          <span className="mono">{formatCompactTokens(agent.input_tokens + agent.output_tokens)} tok</span>
        </div>

        <div className="scroll-area" style={{ maxHeight: '60vh', padding: '4px 2px' }}>
          {primaryProc && (
            <div style={{ marginBottom: '10px' }}>
              <div className="mono" style={{ fontSize: '11px', color: '#10b981', marginBottom: '4px' }}>
                PID {primaryProc.pid}: {primaryProc.command}
              </div>
              {liveStdout && (
                <pre className="mono md-code-pre" style={{ maxHeight: '220px', borderRadius: '8px' }}>
                  {liveStdout}
                </pre>
              )}
            </div>
          )}

          {agent.recent_steps.map((step) => (
            <div key={step.id} className={`step-row ${step.role}`}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '10.5px',
                  color: 'var(--text-muted)',
                }}
              >
                <span className="mono" style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                  {step.role.toUpperCase()}
                  {step.tool_name ? ` → ${step.tool_name}` : ''}
                </span>
                <span>{formatRelativeTime(step.timestamp, lang)}</span>
              </div>
              <div className="mono" style={{ fontSize: '11.5px', marginTop: '3px' }}>
                {step.preview}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
