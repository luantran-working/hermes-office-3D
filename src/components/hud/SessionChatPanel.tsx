import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Paperclip,
  Send,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import { AgentNode, ChatMessageItem, ChatStreamEvent } from '../../types/hermes';
import {
  apiCancelSessionChat,
  apiGetSessionMessages,
  apiSendSessionChat,
  apiStageChatAttachment,
  subscribeChatStream,
} from '../../utils/hermesApi';
import { exportAgentMarkdownReport } from '../../utils/exportSessionReport';
import type { DataMode } from '../../utils/snapshotSource';
import { getTranslations, Language } from '../../utils/i18n';
import { MarkdownMessage } from './MarkdownMessage';

interface StagedFile {
  name: string;
  size: number;
  path: string;
  isImage: boolean;
  previewUrl?: string;
}

interface LiveBubble {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'error';
  text: string;
  toolName?: string | null;
  imagePreviews?: string[];
}

export interface ChatLaunchRequest {
  id: number;
  prompt: string;
  model: string | null;
  cwd: string | null;
}

interface SessionChatPanelProps {
  selectedAgent: AgentNode | null;
  lang: Language;
  dataMode?: DataMode;
  launchRequest?: ChatLaunchRequest | null;
  onConsumeLaunchRequest?: () => void;
  onRefresh: () => void;
  commandsAvailable?: boolean;
}

function isImageFileName(name: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${bytes}B`;
}

/** Cap rendered history so a 500+ message session stays smooth (t_b616237a). */
const HISTORY_RENDER_LIMIT = 200;

const HistoryBubble = memo(function HistoryBubble({
  msg,
  copiedLabel,
}: {
  msg: ChatMessageItem;
  copiedLabel: string;
}) {
  return (
    <div
      className={`chat-bubble ${
        msg.role === 'user' ? 'user' : msg.role === 'tool' ? 'tool' : 'assistant'
      }`}
    >
      {msg.role === 'tool' ? (
        <>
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
          {msg.content}
        </>
      ) : (
        <MarkdownMessage text={msg.content} copiedLabel={copiedLabel} />
      )}
    </div>
  );
});

const LiveBubbleView = memo(function LiveBubbleView({
  bubble,
  copiedLabel,
}: {
  bubble: LiveBubble;
  copiedLabel: string;
}) {
  const b = bubble;
  return (
    <div key={b.id} className={`chat-bubble ${b.role}`}>
      {b.role === 'tool' ? (
        <>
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
          {b.text}
        </>
      ) : (
        <>
          {b.imagePreviews && b.imagePreviews.length > 0 && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
              {b.imagePreviews.map((url, ui) => (
                <img
                  key={ui}
                  src={url}
                  alt="attachment"
                  style={{
                    maxWidth: '140px',
                    maxHeight: '100px',
                    borderRadius: '8px',
                    objectFit: 'cover',
                  }}
                />
              ))}
            </div>
          )}
          <MarkdownMessage text={b.text} copiedLabel={copiedLabel} />
        </>
      )}
    </div>
  );
});

export function SessionChatPanel({
  selectedAgent,
  lang,
  dataMode = 'tauri',
  launchRequest,
  onConsumeLaunchRequest,
  onRefresh,
  commandsAvailable = true,
}: SessionChatPanelProps) {
  const tr = getTranslations(lang);
  const [history, setHistory] = useState<ChatMessageItem[]>([]);
  // Windowed history render (t_b616237a): only the newest N messages mount.
  const [historyLimit, setHistoryLimit] = useState(HISTORY_RENDER_LIMIT);
  const visibleHistory = useMemo(
    () => (history.length > historyLimit ? history.slice(history.length - historyLimit) : history),
    [history, historyLimit]
  );
  const hiddenCount = history.length - visibleHistory.length;
  const [liveBubbles, setLiveBubbles] = useState<LiveBubble[]>([]);
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<StagedFile[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeSessionOverride, setActiveSessionOverride] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const prevHistoryLen = useRef(0);
  const activeRunIdRef = useRef<string | null>(null);
  activeRunIdRef.current = activeRunId;

  const targetSessionId = selectedAgent?.id ?? activeSessionOverride;

  useEffect(() => {
    setLiveBubbles([]);
    setHistoryLimit(HISTORY_RENDER_LIMIT);
    if (!targetSessionId) {
      setHistory([]);
      return;
    }
    apiGetSessionMessages(targetSessionId, dataMode)
      .then((msgs) => setHistory(msgs))
      .catch((err) => console.error('Failed to load session messages:', err));
  }, [targetSessionId, dataMode]);

  useEffect(() => {
    // Only auto-scroll when the user is already near the bottom — never yank
    // them away from older messages, and skip smooth animation during token
    // streaming (t_b616237a).
    const el = chatScrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (nearBottom) {
      scrollEndRef.current?.scrollIntoView({
        behavior: history.length !== prevHistoryLen.current ? 'smooth' : 'auto',
      });
    }
    prevHistoryLen.current = history.length;
  }, [history.length, liveBubbles]);

  // Handle launching a brand new session from LaunchWorkModal
  useEffect(() => {
    if (!launchRequest) return;
    setActiveSessionOverride(null);
    setHistory([]);
    setLiveBubbles([{ id: `usr_${Date.now()}`, role: 'user', text: launchRequest.prompt }]);
    apiSendSessionChat(
      {
        sessionId: null,
        prompt: launchRequest.prompt,
        attachmentPaths: [],
        model: launchRequest.model,
        cwd: launchRequest.cwd,
      },
      dataMode
    )
      .then((runId) => setActiveRunId(runId))
      .catch((err) => {
        setLiveBubbles((prev) => [
          ...prev,
          { id: `send_err_${Date.now()}`, role: 'error', text: String(err) },
        ]);
      });
    onConsumeLaunchRequest?.();
  }, [launchRequest, onConsumeLaunchRequest, dataMode]);

  useEffect(() => {
    const handleStreamEvent = (ev: ChatStreamEvent) => {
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
            return [...prev.slice(0, -1), { ...last, text: last.text + ev.text }];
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
            text: ev.text
              ? `${ev.tool_name || 'tool'}: ${ev.text}`
              : `Running ${ev.tool_name || 'tool'}...`,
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
        const sid = ev.session_id || targetSessionId;
        if (sid) {
          apiGetSessionMessages(sid, dataMode)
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
    };

    return subscribeChatStream(dataMode, () => activeRunIdRef.current, handleStreamEvent);
  }, [selectedAgent, targetSessionId, onRefresh, dataMode]);

  const stageFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    for (const file of arr) {
      try {
        const name = file.name || `paste_${Date.now()}.png`;
        const isImg = isImageFileName(name);
        const buf = await file.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buf));
        const stagedPath = await apiStageChatAttachment(name, bytes, dataMode);
        const previewUrl = isImg ? URL.createObjectURL(file) : undefined;
        setAttachments((prev) => [
          ...prev,
          {
            name,
            size: file.size,
            path: stagedPath,
            isImage: isImg,
            previewUrl,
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

    if (!commandsAvailable) {
      setLiveBubbles((prev) => [
        ...prev,
        {
          id: `preview_${Date.now()}`,
          role: 'error',
          text: 'Chat requires Desktop Tauri or an active Tailscale Bridge connection.',
        },
      ]);
      return;
    }

    const attachmentPaths = attachments.map((a) => a.path);
    const imagePreviews = attachments
      .filter((a) => a.isImage && a.previewUrl)
      .map((a) => a.previewUrl!);

    const displayMsg =
      attachments.length > 0
        ? `${text ? text + '\n' : ''}${attachments.map((a) => `📎 ${a.name}`).join('  ')}`
        : text;

    setLiveBubbles((prev) => [
      ...prev,
      { id: `usr_${Date.now()}`, role: 'user', text: displayMsg, imagePreviews },
    ]);
    setPrompt('');
    setAttachments([]);

    try {
      const runId = await apiSendSessionChat(
        {
          sessionId: targetSessionId || null,
          prompt: text,
          attachmentPaths,
          model: null,
          cwd: null,
        },
        dataMode
      );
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
    apiCancelSessionChat(activeRunId, dataMode).catch(console.error);
    setActiveRunId(null);
  };

  return (
    <div className="chat-shell">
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          {activeRunId && (
            <span className="mono" style={{ color: '#38bdf8', fontSize: '10px' }}>
              ● {tr.chatThinking}
            </span>
          )}
          {selectedAgent && (
            <button
              type="button"
              className="btn"
              style={{ padding: '2px 7px', fontSize: '10px' }}
              title="Export Markdown (.md)"
              onClick={() => {
                exportAgentMarkdownReport(selectedAgent, dataMode).catch(console.error);
              }}
            >
              <Download size={10} /> .md
            </button>
          )}
        </div>
      </div>

      <div className="chat-messages" ref={chatScrollRef}>
        {history.length === 0 && liveBubbles.length === 0 ? (
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '24px 12px' }}>
            {tr.chatEmpty}
          </div>
        ) : (
          <>
            {hiddenCount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 8px' }}>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '3px 10px', fontSize: '10.5px' }}
                  onClick={() => setHistoryLimit((prev) => prev + HISTORY_RENDER_LIMIT)}
                >
                  {tr.loadOlderMessages(hiddenCount)}
                </button>
              </div>
            )}
            {visibleHistory.map((msg) => (
              <HistoryBubble key={msg.id} msg={msg} copiedLabel={tr.copiedLabel} />
            ))}

            {liveBubbles.map((b) => (
              <LiveBubbleView key={b.id} bubble={b} copiedLabel={tr.copiedLabel} />
            ))}
          </>
        )}
        <div ref={scrollEndRef} />
      </div>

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
                {att.isImage && att.previewUrl ? (
                  <img src={att.previewUrl} alt={att.name} className="chat-thumb" />
                ) : (
                  <FileText size={12} color="#38bdf8" />
                )}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '140px' }}>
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
