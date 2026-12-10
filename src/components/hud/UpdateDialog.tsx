import { useRef, useState } from 'react';
import { ArrowUpCircle, Download, Loader2, X } from 'lucide-react';
import { useModalA11y } from '../../hooks/useModalA11y';
import type { Translations } from '../../utils/i18n';
import { downloadAndInstallUpdate } from '../../utils/updater';
import type { AvailableUpdate } from '../../utils/updatePrompt';

interface UpdateDialogProps {
  tr: Translations;
  update: AvailableUpdate;
  /** Called when the user chooses "later" (persisted per version by the caller). */
  onDismiss: () => void;
  onToast: (message: string) => void;
}

/**
 * Launch-time update prompt: tells the user a newer build exists and can
 * download + install it in place, then relaunch into the new version.
 */
export function UpdateDialog({ tr, update, onDismiss, onToast }: UpdateDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useModalA11y(dialogRef, busy ? () => undefined : onDismiss);

  const handleInstall = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setPercent(0);
    try {
      await downloadAndInstallUpdate(update.update, (progress) => setPercent(progress.percent));
      onToast(tr.settingUpdateRestart);
      // relaunch() is already in flight — the window will restart on its own.
    } catch (err) {
      setBusy(false);
      setPercent(null);
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      onToast(tr.settingUpdateError(message));
    }
  };

  return (
    <div
      className="dialog-backdrop"
      style={{ zIndex: 120 }}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onDismiss();
      }}
    >
      <div
        ref={dialogRef}
        className="dialog-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-dialog-title"
      >
        <div className="dialog-header">
          <div className="settings-title" id="update-dialog-title">
            <ArrowUpCircle size={16} color="#22c55e" />
            {tr.updatePromptTitle}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onDismiss}
            disabled={busy}
            aria-label={tr.closeDialog}
            title={tr.closeDialog}
          >
            <X size={13} />
          </button>
        </div>

        <p style={{ margin: '4px 0 0', fontSize: 12.5, lineHeight: 1.6, color: 'var(--text-muted)' }}>
          {tr.updatePromptBody(update.version, update.currentVersion)}
        </p>

        {update.notes ? (
          <div style={{ display: 'grid', gap: 6 }}>
            <span className="mono" style={{ fontSize: 10.5, letterSpacing: '0.06em', color: 'var(--text-dim)' }}>
              {tr.updatePromptNotes}
            </span>
            <div
              className="mono"
              style={{
                fontSize: 11,
                lineHeight: 1.65,
                whiteSpace: 'pre-wrap',
                maxHeight: 160,
                overflow: 'auto',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--panel-border)',
                background: 'rgba(2, 6, 23, 0.45)',
                color: 'var(--text-muted)',
              }}
            >
              {update.notes}
            </div>
          </div>
        ) : null}

        {percent !== null && (
          <div style={{ display: 'grid', gap: 6 }} aria-live="polite">
            <div className="mono" style={{ fontSize: 11, color: '#38bdf8' }}>
              {tr.settingUpdateProgress(percent)}
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              style={{
                height: 6,
                borderRadius: 999,
                background: 'rgba(148, 163, 184, 0.25)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${percent}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: 'linear-gradient(90deg, #0ea5e9, #22c55e)',
                  transition: 'width 200ms ease',
                }}
              />
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="mono" style={{ margin: 0, fontSize: 11, color: '#f87171' }}>
            {tr.settingUpdateError(error)}
          </p>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 6 }}>
          <button type="button" className="btn" onClick={onDismiss} disabled={busy}>
            {tr.updatePromptLater}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void handleInstall()}
            disabled={busy}
            style={{ color: '#22c55e', borderColor: 'rgba(34, 197, 94, 0.45)' }}
          >
            {busy ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
            {tr.updatePromptNow}
          </button>
        </div>
      </div>
    </div>
  );
}
