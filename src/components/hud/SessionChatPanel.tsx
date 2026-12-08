import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  FileText,
  Image as ImageIcon,
  Paperclip,
  Send,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import { AgentNode, ChatMessageItem, ChatStreamEvent } from '../../types/hermes';
import { getTranslations, Language } from '../../utils/i18n';

interface StagedFile {
  name: string;
  size: number;
  path: string;
  isImage: boolean;
}

interface LiveBubble {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'error';
  text: string;
  toolName?: string | null;
}

interface SessionChatPanelProps {
  selectedAgent: AgentNode | null;
  lang: Language;
  onRefresh: () => void;
}

function isImageFileName(name: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${bytes}B`;
}

export function SessionChatPanel({
  selectedAgent,
  lang,
  onRefresh,
}: SessionChatPanelProps) {
  const tr = getTranslations(lang);
  const [history, setHistory] = useState<ChatMessageItem[]>([]);
  const [liveBubbles, setLiveBubbles] = useState<LiveBubble[]>([]);
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<StagedFile[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeSessionOverride, setActiveSessionOverride] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const activeRunIdRef = useRef<string | null>(null);
  activeRunIdRef.current = activeRunId;

  const targetSessionId = selectedAgent?.id ?? activeSessionOverride;

  // Load real message history from state.db whenever target session changes
  useEffect(() => {
    setLiveBubbles([]);
    if (!targetSessionId) {
      setHistory([]);
      return;
    }
    invoke<ChatMessageItem[]>('get_session_messages', { sessionId: targetSessionId })
      .then((msgs) => setHistory(msgs))
      .catch((err) => console.error('Failed to load session messages:', err));
  }, [targetSessionId]);

  // Auto-scroll to bottom when messages or live stream update
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history.length, liveBubbles]);

  // Subscribe to streaming JSONL events from Rust hermes chat process
  useEffect(() => {
    let unlistenFn: (() => void) | undefined;
    listen<ChatStreamEvent>('hermes-chat-event', (event) => {
      const ev = event.payload;
      if (!activeRunIdRef.current || ev.run_id !== activeRunIdRef.current) {
        return;
      }

      if (ev.session_id && !selectedAgent) {
        setActiveSessionOverride(ev.session_id);
      }

      if (ev.event_type === 'text') {
        setLiveBubbles((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === 'assistant') {
            return [
              ...prev.slice(0, -1),
              { ...last, text: last.text + ev.text },
            ];
          }
          return [
            ...prev,
            { id: `ast_${Date.now()}_${Math.random()}`, role: 'assistant', text: ev.text },
          ];
        });
      } else if (ev.event_type === 'tool_use') {
        setLiveBubbles((prev) => [
          ...prev,
          {
            id: `tool_${Date.now()}_${Math.random()}`,
            role: 'tool',
            toolName: ev.tool_name,
            text: ev.text ? `${ev.tool_name || 'tool'}: ${ev.text}` : `Running ${ev.tool_name || 'tool'}...`,
          },
        ]);
      } else if (ev.event_type === 'tool_result') {
        setLiveBubbles((prev) => [
          ...prev,
          {
            id: `tres_${Date.now()}_${Math.random()}`,
            role: ev.is_error ? 'error' : 'tool',
            toolName: ev.tool_name,
            text: ev.text
              ? `[${ev.tool_name || 'tool'} result] ${ev.text}`
              : `[${ev.tool_name || 'tool'} completed]`,
          },
        ]);
      } else if (ev.event_type === 'result') {
        setActiveRunId(null);
        if (ev.is_error && ev.text) {
          setLiveBubbles((prev) => [
            ...prev,
            { id: `err_${Date.now()}`, role: 'error', text: ev.text },
          ]);
        } else if (ev.text) {
          setLiveBubbles((prev) => {
            const hasAst = prev.some((b) => b.role === 'assistant' && b.text.trim().length > 0);
            if (hasAst) return prev;
            return [
              ...prev,
              { id: `ast_final_${Date.now()}`, role: 'assistant', text: ev.text },
            ];
          });
        }
        // Sync updated DB history & 3D telemetry
        const sid = ev.session_id || targetSessionId;
        if (sid) {
          invoke<ChatMessageItem[]>('get_session_messages', { sessionId: sid })
            .then((msgs) => {
              setHistory(msgs);
              setLiveBubbles([]);
            })
            .catch(() => {});
        }
        onRefresh();
      } else if (ev.event_type === 'error' || ev.event_type === 'done') {
        setActiveRunId(null);
        if (ev.is_error && ev.text) {
          setLiveBubbles((prev) => [
            ...prev,
            { id: `err_${Date.now()}`, role: 'error', text: ev.text },
          ]);
        }
        onRefresh();
      }
    })
      .then((unlisten) => {
        unlistenFn = unlisten;
      })
      .catch(console.error);

    return () => {
      if (unlistenFn) unlistenFn();
    };
  }, [selectedAgent, targetSessionId, onRefresh]);

  const stageFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    for (const file of arr) {
      try {
        const buf = await file.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buf));
        const stagedPath = await invoke<string>('stage_chat_attachment', {
          fileName: file.name || `paste_${Date.now()}.png`,
          bytes,
        });
        setAttachments((prev) => [
          ...prev,
          {
            name: file.name || 'image.png',
            size: file.size,
            path: stagedPath,
            isImage: isImageFileName(file.name || 'image.png'),
          },
        ]);
      } catch (err) {
        setLiveBubbles((prev) => [
          ...prev,
          { id: `att_err_${Date.now()}`, role: 'error', text: String(err) },
        ]);
      }
    }
  };

  const handleSend = async () => {
    const text = prompt.trim();
    if ((!text && attachments.length === 0) || activeRunId) return;

    const attachmentPaths = attachments.map((a) => a.path);
    const displayMsg =
      attachments.length > 0
        ? `${text ? text + '\n' : ''}${attachments.map((a) => `📎 ${a.name}`).join('  ')}`
        : text;

    setLiveBubbles((prev) => [
      ...prev,
      { id: `usr_${Date.now()}`, role: 'user', text: displayMsg },
    ]);
    setPrompt('');
    setAttachments([]);

    try {
      const runId = await invoke<string>('send_session_chat', {
        sessionId: targetSessionId || null,
        prompt: text,
        attachmentPaths,
      });
      setActiveRunId(runId);
    } catch (err) {
      setLiveBubbles((prev) => [
        ...prev,
        { id: `send_err_${Date.now()}`, role: 'error', text: String(err) },
      ]);
    }
  };

  const handleStop = () => {
    if (!activeRunId) return;
    invoke('cancel_session_chat', { runId: activeRunId }).catch(console.error);
    setActiveRunId(null);
  };

  return (
    <div className="chat-shell">
      {/* Session Banner */}
      <div
        style={{
          padding: '7px 12px',
          borderBottom: '1px solid var(--panel-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          fontSize: '11px',
        }}
      >
        <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedAgent
            ? tr.chatResuming(selectedAgent.name)
            : targetSessionId
              ? tr.chatResuming(targetSessionId.slice(0, 18))
              : tr.chatNewSession}
        </span>
        {activeRunId && (
          <span className="mono" style={{ color: '#38bdf8', fontSize: '10px', flexShrink: 0 }}>
            ● {tr.chatThinking}
          </span>
        )}
      </div>

      {/* Scrollable Conversation Thread */}
      <div className="chat-messages">
        {history.length === 0 && liveBubbles.length === 0 ? (
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '24px 12px' }}>
            {tr.chatEmpty}
          </div>
        ) : (
          <>
            {history.map((msg) => (
              <div
                key={msg.id}
                className={`chat-bubble ${
                  msg.role === 'user' ? 'user' : msg.role === 'tool' ? 'tool' : 'assistant'
                }`}
              >
                {msg.role === 'tool' && (
                  <div
                    className="mono"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '10px',
                      fontWeight: 700,
                      color: '#f59e0b',
                      marginBottom: '3px',
                    }}
                  >
                    <Wrench size={10} /> {msg.tool_name || 'tool'}
                  </div>
                )}
                {msg.content}
              </div>
            ))}

            {liveBubbles.map((b) => (
              <div key={b.id} className={`chat-bubble ${b.role}`}>
                {b.role === 'tool' && (
                  <div
                    className="mono"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '10px',
                      fontWeight: 700,
                      color: '#f59e0b',
                      marginBottom: '2px',
                    }}
                  >
                    <Wrench size={10} /> {b.toolName || 'tool'}
                  </div>
                )}
                {b.text}
              </div>
            ))}
          </>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Composer with File Picker, Drag-Drop & Paste */}
      <div
        className={`chat-composer ${dragOver ? 'drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) {
            void stageFiles(e.dataTransfer.files);
          }
        }}
      >
        {attachments.length > 0 && (
          <div className="chat-attachments">
            {attachments.map((att, idx) => (
              <span key={`${att.path}-${idx}`} className="chat-chip mono">
                {att.isImage ? <ImageIcon size={11} color="#38bdf8" /> : <FileText size={11} color="#38bdf8" />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '160px' }}>
                  {att.name}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>({formatFileSize(att.size)})</span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((_, i) => i !== idx))
                  }
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'inherit',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'inline-flex',
                  }}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <textarea
          className="chat-textarea"
          placeholder={tr.chatPlaceholder}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          onPaste={(e) => {
            const files = e.clipboardData?.files;
            if (files && files.length > 0) {
              e.preventDefault();
              void stageFiles(files);
            }
          }}
        />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files?.length) {
                  void stageFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 9px', fontSize: '11px' }}
              onClick={() => fileInputRef.current?.click()}
              title={tr.chatAttachFile}
            >
              <Paperclip size={12} /> {tr.chatAttachFile}
            </button>
          </div>

          {activeRunId ? (
            <button
              type="button"
              className="btn"
              style={{
                padding: '5px 12px',
                fontSize: '11.5px',
                color: '#ef4444',
                borderColor: 'rgba(239,68,68,0.45)',
              }}
              onClick={handleStop}
            >
              <Square size={11} /> {tr.chatStop}
            </button>
          ) : (
            <button
              type="button"
              className="btn active"
              style={{ padding: '5px 12px', fontSize: '11.5px', fontWeight: 600 }}
              onClick={() => void handleSend()}
              disabled={!prompt.trim() && attachments.length === 0}
            >
              <Send size={12} /> {tr.chatSend}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
