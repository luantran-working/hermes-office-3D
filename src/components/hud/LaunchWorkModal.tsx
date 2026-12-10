import { useRef, useState } from 'react';
import { ListPlus, Play, X } from 'lucide-react';
import { ProjectInfo } from '../../types/hermes';
import { useModalA11y } from '../../hooks/useModalA11y';
import { apiCreateKanbanTask } from '../../utils/hermesApi';
import type { DataMode } from '../../utils/snapshotSource';
import { getTranslations, Language } from '../../utils/i18n';

interface LaunchWorkModalProps {
  projects: ProjectInfo[];
  lang: Language;
  dataMode?: DataMode;
  onClose: () => void;
  onCreatedSession: (prompt: string, model: string | null, cwd: string | null) => void;
  onCreatedKanbanTask: () => void;
}

export function LaunchWorkModal({
  projects,
  lang,
  dataMode = 'tauri',
  onClose,
  onCreatedSession,
  onCreatedKanbanTask,
}: LaunchWorkModalProps) {
  const tr = getTranslations(lang);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(dialogRef, onClose);
  const [mode, setMode] = useState<'session' | 'kanban'>('session');
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState('');
  const [cwd, setCwd] = useState('');
  const [priority, setPriority] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'session') {
      if (!prompt.trim()) return;
      onCreatedSession(
        prompt.trim(),
        model.trim() || null,
        cwd.trim() || null
      );
      onClose();
      return;
    }

    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await apiCreateKanbanTask(title.trim(), prompt.trim(), priority, dataMode);
      onCreatedKanbanTask();
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog-modal"
        role="dialog"
        aria-modal="true"
        aria-label={tr.newModalTitle}
        style={{ width: 'min(460px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-header">
          <div className="settings-title">
            <ListPlus size={15} color="#0ea5e9" />
            {tr.newModalTitle}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr.closeDialog}>
            <X size={13} />
          </button>
        </div>

        <div className="segmented-group" style={{ width: '100%' }}>
          <button
            type="button"
            className={`seg-btn ${mode === 'session' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setMode('session')}
          >
            <Play size={11} /> {tr.newSessionTab}
          </button>
          <button
            type="button"
            className={`seg-btn ${mode === 'kanban' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setMode('kanban')}
          >
            <ListPlus size={11} /> {tr.newKanbanTab}
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {mode === 'kanban' && (
            <div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                {tr.fieldTitle}
              </div>
              <input
                type="text"
                className="search-box"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
          )}

          <div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
              {tr.fieldPrompt}
            </div>
            <textarea
              className="chat-textarea"
              style={{ minHeight: '76px' }}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              required={mode === 'session'}
            />
          </div>

          {mode === 'session' ? (
            <>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  {tr.fieldProjectDir}
                </div>
                <input
                  type="text"
                  list="hermes-project-dirs"
                  className="search-box mono"
                  placeholder="D:\SourceCode2026\..."
                  value={cwd}
                  onChange={(e) => setCwd(e.target.value)}
                />
                <datalist id="hermes-project-dirs">
                  {projects
                    .filter((p) => p.primary_path)
                    .map((p) => (
                      <option key={p.id} value={p.primary_path!}>
                        {p.name}
                      </option>
                    ))}
                </datalist>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  {tr.fieldModel}
                </div>
                <input
                  type="text"
                  className="search-box mono"
                  placeholder="deepseek-v4.1-flash"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
              </div>
            </>
          ) : (
            <div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                {tr.fieldPriority}
              </div>
              <div className="segmented-group">
                {[0, 1, 2].map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`seg-btn mono ${priority === p ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => setPriority(p)}
                  >
                    P{p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="mono" style={{ fontSize: '11px', color: '#ef4444' }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn active"
            style={{ justifyContent: 'center', padding: '8px', marginTop: '4px' }}
            disabled={submitting}
          >
            {mode === 'session' ? tr.startSessionAction : tr.createTaskAction}
          </button>
        </form>
      </div>
    </div>
  );
}
