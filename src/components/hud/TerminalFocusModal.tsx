import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useModalA11y } from '../../hooks/useModalA11y';
import {
  Download,
  FolderOpen,
  MessageCircle,
  Send,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { AgentNode, ChatStreamEvent } from '../../types/hermes';
import { exportAgentMarkdownReport } from '../../utils/exportSessionReport';
import {
  apiCancelSessionChat,
  apiKillProcess,
  apiReadProcessLog,
  apiSendSessionChat,
  subscribeChatStream,
} from '../../utils/hermesApi';
import { getTranslations, Language } from '../../utils/i18n';
import { formatCompactTokens, formatRelativeTime, getStatusMeta } from '../../utils/labLayout';
import type { DataMode } from '../../utils/snapshotSource';
import { MarkdownMessage } from './MarkdownMessage';

interface TerminalFocusModalProps {
  agent: AgentNode;
  lang: Language;
  dataMode?: DataMode;
  commandsAvailable?: boolean;
  onRefresh?: () => void;
  onToast?: (msg: string) => void;
  onClose: () => void;
  onOpenChat: (agentId: string) => void;
}

export function TerminalFocusModal({
  agent,
  lang,
  dataMode = 'tauri',
  commandsAvailable = true,
  onRefresh,
  onToast,
  onClose,
  onOpenChat,
}: TerminalFocusModalProps) {
  const tr = getTranslations(lang);
  const meta = getStatusMeta(agent.status, lang);
  const [liveStdout, setLiveStdout] = useState<string>('');
  const [quickPrompt, setQuickPrompt] = useState('');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [replyLog, setReplyLog] = useState<
    Array<{ id: string; role: 'user' | 'assistant' | 'tool' | 'error'; text: string }>
  >([]);

  const activeRunIdRef = useRef<string | null>(null);
  activeRunIdRef.current = activeRunId;
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(dialogRef, onClose);

  const primaryProc =
    agent.active_processes.find((p) => p.has_output_log) ?? agent.active_processes[0];

  // Stream live process stdout via Tauri OR remote Tailscale Bridge
  useEffect(() => {
    if (!primaryProc?.has_output_log) {
      setLiveStdout('');
      return;
    }
    const fetchLog = () => {
      apiReadProcessLog(primaryProc.session_id, dataMode)
        .then(setLiveStdout)
        .catch(() => {});
    };
    fetchLog();
    const id = window.setInterval(fetchLog, 1200);
    return () => window.clearInterval(id);
  }, [primaryProc?.session_id, primaryProc?.has_output_log, dataMode]);

  // Subscribe to quick-reply response stream
  useEffect(() => {
    const onEvent = (ev: ChatStreamEvent) => {
      if (!activeRunIdRef.current || ev.run_id !== activeRunIdRef.current) return;

      if (ev.event_type === 'text') {
        setReplyLog((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === 'assistant') {
            return [...prev.slice(0, -1), { ...last, text: last.text + ev.text }];
          }
          return [
            ...prev,
            { id: `ast_${Date.now()}_${Math.random()}`, role: 'assistant', text: ev.text },
          ];
        });
      } else if (ev.event_type === 'tool_use') {
        setReplyLog((prev) => [
          ...prev,
          {
            id: `tool_${Date.now()}_${Math.random()}`,
            role: 'tool',
            text: `${ev.tool_name || 'tool'}: ${ev.text || 'running...'}`,
          },
        ]);
      } else if (ev.event_type === 'tool_result') {
        setReplyLog((prev) => [
          ...prev,
          {
            id: `tres_${Date.now()}_${Math.random()}`,
            role: ev.is_error ? 'error' : 'tool',
            text: `[${ev.tool_name || 'tool'}] ${ev.text || 'completed'}`,
          },
        ]);
      } else if (
        ev.event_type === 'result' ||
        ev.event_type === 'error' ||
        ev.event_type === 'done'
      ) {
        setActiveRunId(null);
        if (ev.is_error && ev.text) {
          setReplyLog((prev) => [
            ...prev,
            { id: `err_${Date.now()}`, role: 'error', text: ev.text },
          ]);
        } else if (ev.event_type === 'result' && ev.text) {
          setReplyLog((prev) => {
            const hasAst = prev.some((b) => b.role === 'assistant' && b.text.trim().length > 0);
            return hasAst
              ? prev
              : [...prev, { id: `ast_final_${Date.now()}`, role: 'assistant', text: ev.text }];
          });
        }
        onRefresh?.();
      }
    };

    return subscribeChatStream(dataMode, () => activeRunIdRef.current, onEvent);
  }, [dataMode, onRefresh]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [replyLog]);

  const handleQuickSend = async () => {
    const text = quickPrompt.trim();
    if (!text || activeRunId || !commandsAvailable) return;
    setReplyLog((prev) => [
      ...prev,
      { id: `usr_${Date.now()}`, role: 'user', text },
    ]);
    setQuickPrompt('');
    try {
      const runId = await apiSendSessionChat(
        {
          sessionId: agent.id,
          prompt: text,
          attachmentPaths: [],
          model: null,
          cwd: null,
        },
        dataMode
      );
      setActiveRunId(runId);
    } catch (err) {
      setReplyLog((prev) => [
        ...prev,
        { id: `err_${Date.now()}`, role: 'error', text: String(err) },
      ]);
    }
  };

  const handleStopQuickReply = () => {
    if (!activeRunId) return;
    apiCancelSessionChat(activeRunId, dataMode).catch(console.error);
    setActiveRunId(null);
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog-modal"
        role="dialog"
        aria-modal="true"
        aria-label={agent.name}
        style={{ width: 'min(780px, 95vw)', maxHeight: '86vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: 'wrap' }}>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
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
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 9px', fontSize: '11.5px' }}
              title="Export Markdown (.md)"
              onClick={() => {
                exportAgentMarkdownReport(agent, dataMode)
                  .then((saved) => onToast?.(`Exported: ${saved}`))
                  .catch((err) => onToast?.(String(err)));
              }}
            >
              <Download size={12} color="#10b981" /> .md
            </button>
            {dataMode === 'tauri' && agent.cwd && (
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
            <button type="button" className="icon-btn" onClick={onClose} aria-label={tr.closeDialog}>
              <X size={13} />
            </button>
          </div>
        </div>

        <div style={{ fontSize: '12px', color: 'var(--text-soft)' }}>
          {agent.title} · <span className="mono">{agent.model}</span> ·{' '}
          <span className="mono">
            {formatCompactTokens(agent.input_tokens + agent.output_tokens)} tok
          </span>
        </div>

        <div className="scroll-area" style={{ maxHeight: '52vh', padding: '4px 2px', flex: 1 }}>
          {primaryProc && (
            <div style={{ marginBottom: '10px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  marginBottom: '4px',
                }}
              >
                <span className="mono" style={{ fontSize: '11px', color: '#10b981' }}>
                  PID {primaryProc.pid}: {primaryProc.command}
                </span>
                {commandsAvailable && (
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '2px 7px', fontSize: '10px', color: '#ef4444' }}
                    onClick={() => {
                      apiKillProcess(primaryProc.pid, dataMode)
                        .then(() => {
                          onToast?.(`Stopped PID ${primaryProc.pid}`);
                          onRefresh?.();
                        })
                        .catch((err) => onToast?.(String(err)));
                    }}
                  >
                    <Square size={9} /> {tr.stopPid}
                  </button>
                )}
              </div>
              {liveStdout && (
                <pre className="mono md-code-pre" style={{ maxHeight: '200px', borderRadius: '8px' }}>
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

          {replyLog.length > 0 && (
            <div
              style={{
                marginTop: '10px',
                paddingTop: '8px',
                borderTop: '1px solid var(--panel-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              {replyLog.map((b) => (
                <div
                  key={b.id}
                  className={`chat-bubble ${
                    b.role === 'user'
                      ? 'user'
                      : b.role === 'tool'
                        ? 'tool'
                        : b.role === 'error'
                          ? 'error'
                          : 'assistant'
                  }`}
                >
                  {b.role === 'assistant' ? (
                    <MarkdownMessage text={b.text} />
                  ) : (
                    <div style={{ whiteSpace: 'pre-wrap' }}>{b.text}</div>
                  )}
                </div>
              ))}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        {/* Quick Reply Bar (Works across Desktop Tauri AND Mobile/Web Tailscale Bridge) */}
        <div
          style={{
            display: 'flex',
            gap: '6px',
            alignItems: 'center',
            paddingTop: '8px',
            borderTop: '1px solid var(--panel-border)',
          }}
        >
          <input
            type="text"
            className="search-box"
            style={{ flex: 1, minWidth: 0, fontSize: '12px' }}
            placeholder={
              commandsAvailable
                ? `Quick reply to ${agent.name} (Enter to send)...`
                : 'Quick reply requires Desktop or Live Bridge'
            }
            disabled={!commandsAvailable}
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleQuickSend();
              }
            }}
          />
          {activeRunId ? (
            <button
              type="button"
              className="btn"
              style={{ color: '#ef4444', padding: '7px 11px' }}
              onClick={handleStopQuickReply}
            >
              <Square size={12} /> {tr.chatStop}
            </button>
          ) : (
            <button
              type="button"
              className="btn active"
              style={{ padding: '7px 11px' }}
              disabled={!commandsAvailable || !quickPrompt.trim()}
              onClick={() => void handleQuickSend()}
            >
              <Send size={12} /> {tr.chatSend}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
