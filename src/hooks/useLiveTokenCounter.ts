import { useEffect, useRef, useState } from 'react';

export function useLiveTokenCounter(targetValue: number, opts?: { animate?: boolean }): {
  displayValue: number;
  tokensPerSec: number;
  isFlowing: boolean;
} {
  const animate = opts?.animate ?? true;
  const [displayValue, setDisplayValue] = useState(targetValue);
  const [tokensPerSec, setTokensPerSec] = useState(0);
  const currentRef = useRef(targetValue);
  const targetRef = useRef(targetValue);
  const initializedRef = useRef(false);
  const samplesRef = useRef<{ time: number; total: number }[]>([]);

  useEffect(() => {
    targetRef.current = targetValue;
    const now = performance.now();

    if (targetValue > 0) {
      samplesRef.current.push({ time: now, total: targetValue });
      samplesRef.current = samplesRef.current.filter((s) => now - s.time <= 10_000);
      if (samplesRef.current.length >= 2) {
        const first = samplesRef.current[0];
        const last = samplesRef.current[samplesRef.current.length - 1];
        const dt = (last.time - first.time) / 1000;
        const diff = last.total - first.total;
        if (dt > 0.3 && diff > 0) {
          setTokensPerSec(Math.round(diff / dt));
        } else if (diff <= 0) {
          setTokensPerSec(0);
        }
      }
    }

    // Snap immediately on initial load from 0 -> real DB total
    if (!initializedRef.current && targetValue > 0) {
      initializedRef.current = true;
      currentRef.current = targetValue;
      setDisplayValue(targetValue);
      return;
    }

    // Leaf <TokenCounter/> owns the animation (t_4afcbdb9): skip the rAF
    // loop entirely so the parent never re-renders from token animation.
    // Still sync the raw value so isFlowing stays correct.
    if (!animate) {
      setDisplayValue((prev) => (prev === targetValue ? prev : targetValue));
      return;
    }

    let rafId = 0;
    let lastCommit = 0;
    const step = (now: number) => {
      const diff = targetRef.current - currentRef.current;
      if (Math.abs(diff) < 1) {
        currentRef.current = targetRef.current;
        setDisplayValue(targetRef.current);
        return;
      }
      // Smooth exponential ease toward target
      const delta = diff * 0.18;
      currentRef.current += Math.abs(delta) < 1 ? Math.sign(diff) : delta;
      // Throttle commits to ~10/s so parents re-render at most 10x/sec (t_4afcbdb9)
      if (now - lastCommit >= 100) {
        lastCommit = now;
        setDisplayValue(Math.round(currentRef.current));
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [targetValue, animate]);

  const isFlowing = tokensPerSec > 0 || Math.abs(targetValue - displayValue) > 0;
  return { displayValue, tokensPerSec, isFlowing };
}
