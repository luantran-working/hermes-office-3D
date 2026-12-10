import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Copy, X } from 'lucide-react';
import type { Translations } from '../../utils/i18n';
import {
  clearDiagnostics,
  describeWebGL,
  getDiagnostics,
  installDiagnostics,
  subscribeDiagnostics,
  type DiagnosticEntry,
} from '../../utils/diagnostics';

interface SceneHealthOverlayProps {
  tr: Translations;
  /** Flips true once the WebGL canvas has produced its renderer. */
  sceneReady: boolean;
  /** Milliseconds to wait for the first frame before reporting a stuck scene. */
  timeoutMs?: number;
}

/**
 * Turns a silent 3D failure into something the user can act on: if the scene has
 * not come up, or any runtime error was captured, a compact red card shows the
 * reason plus a copy button so the message can be pasted into a bug report.
 */
export function SceneHealthOverlay({ tr, sceneReady, timeoutMs = 12000 }: SceneHealthOverlayProps) {
  const [entries, setEntries] = useState<DiagnosticEntry[]>(() => getDiagnostics());
  const [stuck, setStuck] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);
  const webgl = useMemo(() => describeWebGL(), []);

  useEffect(() => {
    installDiagnostics();
    const unsubscribe = subscribeDiagnostics(setEntries);
    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (sceneReady) {
      setStuck(false);
      return;
    }
    const timer = window.setTimeout(() => setStuck(true), timeoutMs);
    return () => window.clearTimeout(timer);
  }, [sceneReady, timeoutMs]);

  const visible = !dismissed && (stuck || entries.length > 0);
  if (!visible) return null;

  const lines = [
    `scene ready: ${sceneReady}`,
    `webgl: ${webgl.ok ? 'ok' : 'unavailable'} ${webgl.renderer ?? webgl.reason ?? ''}`.trim(),
    ...entries.map(
      (entry) => `[${entry.kind}] ${new Date(entry.at).toLocaleTimeString()} ${entry.message}`
    ),
  ];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="mono"
      role="alert"
      style={{
        position: 'absolute',
        left: 12,
        bottom: 12,
        zIndex: 90,
        width: 'min(520px, calc(100% - 24px))',
        padding: '10px 12px',
        borderRadius: 12,
        border: '1px solid rgba(248, 113, 113, 0.45)',
        background: 'rgba(12, 10, 16, 0.92)',
        color: '#fecaca',
        backdropFilter: 'blur(12px)',
        display: 'grid',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <AlertTriangle size={14} color="#f87171" />
        <strong style={{ fontSize: 11.5, flex: 1 }}>
          {stuck && !sceneReady ? tr.diagSceneStuck : tr.diagTitle}
        </strong>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void handleCopy()}
          aria-label={tr.diagCopy}
          title={tr.diagCopy}
        >
          <Copy size={12} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            setDismissed(true);
            clearDiagnostics();
          }}
          aria-label={tr.diagClose}
          title={tr.diagClose}
        >
          <X size={12} />
        </button>
      </div>

      {!webgl.ok && (
        <div style={{ fontSize: 10.5, color: '#fca5a5' }}>
          {tr.diagWebglFail}
          {webgl.reason ? ` — ${webgl.reason}` : ''}
        </div>
      )}

      <div style={{ display: 'grid', gap: 3, maxHeight: 120, overflow: 'auto', fontSize: 10.5, lineHeight: 1.5 }}>
        {entries.length === 0 ? (
          <span style={{ color: 'var(--text-muted)' }}>{tr.diagNoErrors}</span>
        ) : (
          entries.map((entry, index) => (
            <span key={`${entry.at}-${index}`} style={{ color: '#fca5a5', wordBreak: 'break-word' }}>
              {entry.message}
            </span>
          ))
        )}
      </div>

      {copied && <span style={{ fontSize: 10, color: '#4ade80' }}>{tr.diagCopied}</span>}
    </div>
  );
}
