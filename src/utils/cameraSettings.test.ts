import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA_FOCUS_SPEED,
  DEFAULT_CAMERA_ROTATE_SPEED,
  DEFAULT_GLASS_OPACITY,
  DEFAULT_HUD_FONT_SCALE,
  DEFAULT_PITCH_LIMIT,
  DEFAULT_ZOOM_SENSITIVITY,
  MIN_POLAR_ANGLE,
  cameraControlProps,
  cameraTransitionStep,
  detailBudget,
  hudStyleVars,
  lab2DMaxZ,
  orthographic2DFrustum,
  shouldShowBubble,
} from './cameraSettings';
import { DEFAULT_LAB_SETTINGS } from './settingsStorage';

describe('cameraControlProps', () => {
  it('maps the defaults to OrbitControls props', () => {
    const props = cameraControlProps({
      cameraRotateSpeed: DEFAULT_LAB_SETTINGS.cameraRotateSpeed,
      zoomSensitivity: DEFAULT_LAB_SETTINGS.zoomSensitivity,
      pitchLimit: DEFAULT_LAB_SETTINGS.pitchLimit,
    });
    expect(props.autoRotateSpeed).toBe(DEFAULT_CAMERA_ROTATE_SPEED);
    expect(props.zoomSpeed).toBe(DEFAULT_ZOOM_SENSITIVITY);
    expect(props.maxPolarAngle).toBeCloseTo((DEFAULT_PITCH_LIMIT * Math.PI) / 180);
    expect(props.minPolarAngle).toBe(MIN_POLAR_ANGLE);
    expect(props.minPolarAngle).toBeLessThan(props.maxPolarAngle);
  });

  it('converts the pitch limit from degrees to radians', () => {
    expect(cameraControlProps({ pitchLimit: 30 }).maxPolarAngle).toBeCloseTo(
      Math.PI / 6
    );
    expect(cameraControlProps({ pitchLimit: 90 }).maxPolarAngle).toBeCloseTo(
      (89 * Math.PI) / 180
    );
  });

  it('clamps out-of-range stored values instead of trusting them', () => {
    const props = cameraControlProps({
      cameraRotateSpeed: 99,
      zoomSensitivity: -4,
      pitchLimit: 5,
    });
    expect(props.autoRotateSpeed).toBe(3);
    expect(props.zoomSpeed).toBe(0.2);
    expect(props.maxPolarAngle).toBeCloseTo((30 * Math.PI) / 180);
  });

  it('falls back to defaults for missing or non-numeric fields', () => {
    const props = cameraControlProps({
      cameraRotateSpeed: Number.NaN,
      zoomSensitivity: undefined as unknown as number,
      pitchLimit: '80' as unknown as number,
    });
    expect(props).toEqual(cameraControlProps({}));
    expect(props.autoRotateSpeed).toBe(DEFAULT_CAMERA_ROTATE_SPEED);
    expect(props.zoomSpeed).toBe(DEFAULT_ZOOM_SENSITIVITY);
  });

  it('keeps minPolarAngle below maxPolarAngle at the tightest pitch', () => {
    const props = cameraControlProps({ pitchLimit: 30 });
    expect(props.minPolarAngle).toBeLessThanOrEqual(props.maxPolarAngle);
  });
});

describe('hudStyleVars', () => {
  it('returns the neutral defaults as CSS variable values', () => {
    const vars = hudStyleVars({
      hudFontScale: DEFAULT_LAB_SETTINGS.hudFontScale,
      glassOpacity: DEFAULT_LAB_SETTINGS.glassOpacity,
    });
    expect(vars).toEqual({
      '--hud-font-scale': DEFAULT_HUD_FONT_SCALE.toFixed(2),
      '--glass-alpha': (DEFAULT_GLASS_OPACITY / 100).toFixed(2),
    });
    expect(vars['--hud-font-scale']).toBe('1.00');
    expect(vars['--glass-alpha']).toBe('1.00');
  });

  it('converts font scale and glass percentage to usable values', () => {
    const vars = hudStyleVars({ hudFontScale: 1.1, glassOpacity: 45 });
    expect(vars['--hud-font-scale']).toBe('1.10');
    expect(vars['--glass-alpha']).toBe('0.45');
  });

  it('clamps font scale and glass opacity to their UI ranges', () => {
    const tooBig = hudStyleVars({ hudFontScale: 9, glassOpacity: 400 });
    expect(tooBig['--hud-font-scale']).toBe('1.25');
    expect(tooBig['--glass-alpha']).toBe('1.00');

    const tooSmall = hudStyleVars({ hudFontScale: 0.1, glassOpacity: 1 });
    expect(tooSmall['--hud-font-scale']).toBe('0.85');
    expect(tooSmall['--glass-alpha']).toBe('0.30');
  });

  it('uses defaults when values are absent or invalid', () => {
    const vars = hudStyleVars({});
    expect(vars['--hud-font-scale']).toBe('1.00');
    expect(vars['--glass-alpha']).toBe('1.00');
  });
});

describe('cameraTransitionStep (cameraFocusSpeed)', () => {
  it('scales the fly-to lerp with the user-tuned speed', () => {
    const slow = cameraTransitionStep(1, 1 / 60);
    const normal = cameraTransitionStep(DEFAULT_CAMERA_FOCUS_SPEED, 1 / 60);
    const fast = cameraTransitionStep(12, 1 / 60);
    expect(slow).toBeLessThan(normal);
    expect(normal).toBeLessThan(fast);
    expect(fast).toBeCloseTo(12 / 60, 5);
  });

  it('never overshoots a full step and clamps bad input', () => {
    expect(cameraTransitionStep(12, 0.5)).toBe(1);
    expect(cameraTransitionStep('fast', 1 / 60)).toBeCloseTo(DEFAULT_CAMERA_FOCUS_SPEED / 60, 5);
    expect(cameraTransitionStep(99, 1 / 60)).toBeCloseTo(12 / 60, 5);
    expect(cameraTransitionStep(0, 1 / 60)).toBeCloseTo(1 / 60, 5);
  });
});

describe('detailBudget (detailLevel)', () => {
  it('buys more shadow resolution and dpr as the level rises', () => {
    const low = detailBudget('low');
    const medium = detailBudget('medium');
    const high = detailBudget('high');
    expect(low.shadowMapSize).toBeLessThan(medium.shadowMapSize);
    expect(medium.shadowMapSize).toBeLessThan(high.shadowMapSize);
    expect(low.dpr[1]).toBeLessThan(high.dpr[1]);
  });

  it('falls back to the highest quality for unknown values', () => {
    expect(detailBudget(undefined)).toEqual(detailBudget('high'));
    expect(detailBudget('ultra')).toEqual(detailBudget('high'));
  });
});

describe('shouldShowBubble (bubbleDensity)', () => {
  const idleQuiet = { active: false, hasError: false, hasThought: false, onBreak: false };
  const working = { active: true, hasError: false, hasThought: false, onBreak: false };
  const erroring = { active: false, hasError: true, hasThought: false, onBreak: false };
  const pondering = { active: false, hasError: false, hasThought: true, onBreak: false };
  const onBreak = { active: false, hasError: false, hasThought: false, onBreak: true };

  it('keeps a low-density office quiet except for errors and breaks', () => {
    expect(shouldShowBubble('low', idleQuiet)).toBe(false);
    expect(shouldShowBubble('low', working)).toBe(false);
    expect(shouldShowBubble('low', erroring)).toBe(true);
    expect(shouldShowBubble('low', onBreak)).toBe(true);
  });

  it('medium matches the original behaviour (working agents only)', () => {
    expect(shouldShowBubble('medium', working)).toBe(true);
    expect(shouldShowBubble('medium', idleQuiet)).toBe(false);
    expect(shouldShowBubble('medium', pondering)).toBe(false);
  });

  it('high also shows idle employees that still have a thought', () => {
    expect(shouldShowBubble('high', pondering)).toBe(true);
    expect(shouldShowBubble('high', working)).toBe(true);
    expect(shouldShowBubble('high', idleQuiet)).toBe(false);
  });

  it('lets the manual "show all bubbles" toggle win at any density', () => {
    expect(shouldShowBubble('low', idleQuiet, true)).toBe(true);
  });

  it('treats an unknown density as medium', () => {
    expect(shouldShowBubble(undefined, working)).toBe(true);
    expect(shouldShowBubble('nope', idleQuiet)).toBe(false);
  });
});

describe('orthographic2DFrustum (fixed 2D camera)', () => {
  it('fits the lab width on a portrait viewport instead of cropping it', () => {
    const f = orthographic2DFrustum(720, 1280, 12);
    const aspect = 720 / 1280;
    expect(f.right - f.left).toBeCloseTo(20.4, 5);
    expect(f.left).toBeCloseTo(-10.2, 5);
    expect(f.right).toBeCloseTo(10.2, 5);
    expect((f.top - f.bottom) / (f.right - f.left)).toBeCloseTo(1 / aspect, 5);
    // Vertical coverage is larger than the lab depth → everything fits.
    expect(f.top).toBeGreaterThan(8.2 - f.centerZ);
    expect(-f.bottom).toBeGreaterThan(f.centerZ + 7.6);
  });

  it('fits the lab depth on a landscape viewport', () => {
    const f = orthographic2DFrustum(1600, 900, 12);
    expect(f.top - f.bottom).toBeCloseTo(8.2 + 7.6, 5);
    expect(f.halfWidth).toBeGreaterThanOrEqual(10.2);
    expect((f.right - f.left) / (f.top - f.bottom)).toBeCloseTo(1600 / 900, 5);
  });

  it('extends the depth for 20 workstations', () => {
    expect(lab2DMaxZ(20)).toBeGreaterThan(lab2DMaxZ(12));
    const small = orthographic2DFrustum(1600, 900, 12);
    const big = orthographic2DFrustum(1600, 900, 20);
    expect(big.top - big.bottom).toBeGreaterThan(small.top - small.bottom);
    expect(big.centerZ).toBeGreaterThan(small.centerZ);
    // The extra rows (z up to 12.3 + desk) stay inside the frustum.
    expect(big.centerZ + big.halfHeight).toBeGreaterThan(12.3);
  });

  it('falls back to an aspect of 1 for invalid viewport sizes', () => {
    const f = orthographic2DFrustum(0, 0, 12);
    expect(f.halfWidth).toBeCloseTo(f.halfHeight, 5);
    expect(f.halfHeight).toBeGreaterThanOrEqual((8.2 + 7.6) / 2);
  });

  it('maps the lab into the safe rect (not behind the HUD panels)', () => {
    // 1280x720 desktop: side rails leave ~470px of free width between them.
    const safe = { left: 335, top: 50, width: 470, height: 620 };
    const f = orthographic2DFrustum(1280, 720, 12, safe);
    const projectX = (worldX: number) => ((worldX - f.cameraX) / f.halfWidth + 1) * 640;
    const projectY = (worldZ: number) => (1 - (f.cameraZ - worldZ) / f.halfHeight) * 360;
    const minX = -10.2;
    const maxX = 10.2;
    const minZ = -7.6;
    const maxZ = 8.2;
    // The world bounds touch the safe rect edges on the limiting axis (width).
    expect(projectX(minX)).toBeCloseTo(safe.left, 4);
    expect(projectX(maxX)).toBeCloseTo(safe.left + safe.width, 4);
    // And stay vertically inside the safe rect too.
    expect(projectY(minZ)).toBeGreaterThanOrEqual(safe.top);
    expect(projectY(maxZ)).toBeLessThanOrEqual(safe.top + safe.height);
    // The lab centre lands on the safe-rect centre.
    expect(projectX(f.centerX)).toBeCloseTo(safe.left + safe.width / 2, 4);
    expect(projectY(f.centerZ)).toBeCloseTo(safe.top + safe.height / 2, 4);
    expect(f.pxPerWorld).toBeCloseTo(safe.width / 20.4, 4);
  });

  it('widens the depth for extra desks beyond the preset and recentres', () => {
    const base = orthographic2DFrustum(1600, 900, 12);
    const extra = orthographic2DFrustum(1600, 900, 12, undefined, 14.1);
    expect(extra.top - extra.bottom).toBeGreaterThan(base.top - base.bottom);
    expect(extra.centerZ).toBeGreaterThan(base.centerZ);
    // Row 5 desks (z = 12.3, +1.8 desk depth = 14.1) stay inside.
    expect(lab2DMaxZ(12, 14.1)).toBeCloseTo(14.1, 5);
    expect(extra.centerZ + extra.halfHeight).toBeGreaterThanOrEqual(14.1);
    expect(extra.centerZ - extra.halfHeight).toBeLessThanOrEqual(-7.6);
  });

  it('ignores a degenerate safe rect and falls back to the full viewport', () => {
    const full = orthographic2DFrustum(1280, 720, 12);
    const degenerate = orthographic2DFrustum(1280, 720, 12, { left: 10, top: 10, width: 0, height: 0 });
    expect(degenerate).toEqual(full);
  });
});
