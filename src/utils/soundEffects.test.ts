import { describe, expect, it } from 'vitest';
import { computeChannelVolume } from './soundEffects';

describe('computeChannelVolume', () => {
  it('mutes when master or channel is disabled', () => {
    expect(computeChannelVolume(false, 100, true, 100)).toBe(0);
    expect(computeChannelVolume(true, 100, false, 100)).toBe(0);
  });

  it('multiplies master and channel percentages', () => {
    expect(computeChannelVolume(true, 70, true, 50)).toBeCloseTo(0.35, 5);
    expect(computeChannelVolume(true, 100, true, 100)).toBe(1);
  });

  it('never exceeds unit gain', () => {
    expect(computeChannelVolume(true, 100, true, 100)).toBeLessThanOrEqual(1);
    expect(computeChannelVolume(true, 0, true, 0)).toBe(0);
  });
});
