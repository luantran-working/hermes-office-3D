import { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import type { Language } from '../utils/i18n';

interface ErrorBoundaryProps {
  children: ReactNode;
  language?: Language;
  /** Optional label shown in the fallback, e.g. "3D scene". */
  scope?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

const COPY = {
  en: {
    title: 'Something went wrong',
    body: 'This part of Hermes Office 3D crashed. Your Hermes sessions are not affected.',
    reload: 'Reload app',
    retry: 'Try again',
  },
  vi: {
    title: 'Có lỗi xảy ra',
    body: 'Phần này của Hermes Office 3D gặp sự cố. Các phiên Hermes của anh không bị ảnh hưởng.',
    reload: 'Tải lại ứng dụng',
    retry: 'Thử lại',
  },
} as const;

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep the trace in the console so devtools/bridge logs can pick it up.
    console.error('[ErrorBoundary]', this.props.scope ?? 'app', error, info.componentStack);
  }

  private handleRetry = () => this.setState({ error: null });

  private handleReload = () => window.location.reload();

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const copy = COPY[this.props.language ?? 'en'];
    return (
      <div
        className="dialog-backdrop"
        style={{ zIndex: 200, padding: 24, background: 'rgba(3, 7, 18, 0.86)' }}
      >
        <div
          className="dialog-modal"
          role="alert"
          style={{ width: 'min(440px, 100%)', padding: 22, display: 'grid', gap: 12 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldAlert size={18} color="#f87171" />
            <strong style={{ fontSize: 14 }}>{copy.title}</strong>
          </div>
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: 'var(--text-muted)' }}>
            {copy.body}
          </p>
          {import.meta.env.DEV && (
            <code
              className="mono"
              style={{
                fontSize: 10.5,
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--panel-border)',
                background: 'rgba(2, 6, 23, 0.6)',
                color: '#fca5a5',
                maxHeight: 96,
                overflow: 'auto',
                whiteSpace: 'pre-wrap',
              }}
            >
              {error.message || String(error)}
            </code>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={this.handleRetry}>
              <RefreshCw size={13} /> {copy.retry}
            </button>
            <button type="button" className="btn" onClick={this.handleReload}>
              {copy.reload}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
