import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDiagnostics,
  describeWebGL,
  getDiagnostics,
  recordDiagnostic,
  subscribeDiagnostics,
} from './diagnostics';

describe('diagnostics ring buffer', () => {
  beforeEach(() => clearDiagnostics());

  it('records and exposes entries newest-last', () => {
    recordDiagnostic('error', 'boom');
    recordDiagnostic('console', 'noise', 'stack');
    const all = getDiagnostics();
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ kind: 'error', message: 'boom' });
    expect(all[1].detail).toBe('stack');
  });

  it('dedupes an identical consecutive message', () => {
    recordDiagnostic('error', 'same');
    recordDiagnostic('error', 'same');
    expect(getDiagnostics()).toHaveLength(1);
  });

  it('caps the buffer so a crash loop cannot grow it forever', () => {
    for (let i = 0; i < 40; i += 1) recordDiagnostic('error', `err ${i}`);
    const all = getDiagnostics();
    expect(all).toHaveLength(12);
    expect(all[all.length - 1].message).toBe('err 39');
  });

  it('drops a listener that unsubscribes and reports nothing without a DOM', () => {
    const spy = vi.fn();
    const unsubscribe = subscribeDiagnostics(spy);
    recordDiagnostic('error', 'first');
    expect(spy).toHaveBeenCalledTimes(1);
    unsubscribe();
    recordDiagnostic('error', 'second');
    expect(spy).toHaveBeenCalledTimes(1);

    // node test env: no document, so the probe must fail gracefully
    const report = describeWebGL();
    expect(report.ok).toBe(false);
    expect(report.reason).toBeTruthy();
  });
});
