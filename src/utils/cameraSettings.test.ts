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
