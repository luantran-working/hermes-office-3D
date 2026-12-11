import { memo, useEffect, useRef, useState } from 'react';

interface TokenCounterProps {
  /** Raw target value from the snapshot; animation state lives here, not in App. */
  value: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Leaf token counter (card t_4afcbdb9).
 *
 * Previously `useLiveTokenCounter` called `setDisplayValue` up to ~60/s in
 * `App` and in the 1170-line `InspectorAndStreamPanel`, re-rendering both on
 * every animation frame. This leaf owns its animated state and throttles
 * commits to at most 10/s, so parents render only when the raw value changes.
 */
export const TokenCounter = memo(function TokenCounter({ value, className, style }: TokenCounterProps) {
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);
  const targetRef = useRef(value);
  const lastCommitRef = useRef(0);

  // Snap immediately on first mount so SSR/initial paint shows the real total.
  const mountedRef = useRef(false);
  useEffect(() => {
    targetRef.current = value;
    if (!mountedRef.current) {
      mountedRef.current = true;
      currentRef.current = value;
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const step = (now: number) => {
      const diff = targetRef.current - currentRef.current;
      if (Math.abs(diff) < 1) {
        if (currentRef.current !== targetRef.current) {
          currentRef.current = targetRef.current;
          setDisplay(targetRef.current);
        }
        return;
      }
      const delta = diff * 0.18;
      currentRef.current += Math.abs(delta) < 1 ? Math.sign(diff) : delta;
      // Throttle commits: at most one setState per 100ms (~10/s).
      if (now - lastCommitRef.current >= 100) {
        lastCommitRef.current = now;
        setDisplay(Math.round(currentRef.current));
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  return (
    <span className={className ?? 'mono'} style={style}>
      {display.toLocaleString()}
    </span>
  );
});
