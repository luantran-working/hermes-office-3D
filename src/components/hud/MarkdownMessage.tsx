import { memo, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface MarkdownMessageProps {
  text: string;
  copiedLabel?: string;
}

function renderInline(line: string): React.ReactNode[] {
  // Split inline code, bold, and URLs cleanly
  const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code key={idx} className="md-inline-code mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noreferrer"
          style={{ color: '#38bdf8', textDecoration: 'underline' }}
        >
          {part}
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function CodeBlock({
  lang,
  code,
  copiedLabel,
}: {
  lang: string;
  code: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard
      .writeText(code)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1400);
      })
      .catch(() => {});
  };

  return (
    <div className="md-code-block">
      <div className="md-code-head">
        <span className="mono">{lang || 'code'}</span>
        <button type="button" className="md-copy-btn" onClick={handleCopy}>
          {copied ? <Check size={11} color="#10b981" /> : <Copy size={11} />}
          {copied ? copiedLabel : 'Copy'}
        </button>
      </div>
      <pre className="mono md-code-pre">{code}</pre>
    </div>
  );
}

/**
 * Memoized Markdown renderer (t_b616237a). Stream appends only change the
 * last bubble's `text`, so with memo + useMemo every settled bubble parses
 * exactly once instead of on each streamed token.
 */
export const MarkdownMessage = memo(function MarkdownMessage({ text, copiedLabel = 'Copied' }: MarkdownMessageProps) {
  const segments = useMemo(() => text.split(/(```[\s\S]*?```)/g), [text]);

  return (
    <div className="md-root">
      {segments.map((seg, idx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3);
          const firstNl = inner.indexOf('\n');
          const lang = firstNl >= 0 ? inner.slice(0, firstNl).trim() : '';
          const code = firstNl >= 0 ? inner.slice(firstNl + 1).replace(/\n$/, '') : inner;
          return <CodeBlock key={idx} lang={lang} code={code} copiedLabel={copiedLabel} />;
        }

        const lines = seg.split('\n');
        return (
          <div key={idx}>
            {lines.map((line, li) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={li} style={{ height: '5px' }} />;
              }
              if (/^#{1,3}\s+/.test(trimmed)) {
                const content = trimmed.replace(/^#{1,3}\s+/, '');
                return (
                  <div key={li} style={{ fontWeight: 700, fontSize: '12.5px', margin: '4px 0 2px' }}>
                    {renderInline(content)}
                  </div>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={li} style={{ display: 'flex', gap: '6px', paddingLeft: '4px' }}>
                    <span style={{ color: '#38bdf8' }}>•</span>
                    <span style={{ flex: 1, minWidth: 0 }}>{renderInline(trimmed.slice(2))}</span>
                  </div>
                );
              }
              return <div key={li}>{renderInline(line)}</div>;
            })}
          </div>
        );
      })}
    </div>
  );
});
