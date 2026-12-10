/** Floating transient toast used for action feedback (screenshot saved, errors...). */
export function ToastBubble({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      className="glass-panel mono"
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        bottom: '56px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 80,
        padding: '8px 14px',
        fontSize: '11.5px',
        color: '#38bdf8',
      }}
    >
      {message}
    </div>
  );
}
