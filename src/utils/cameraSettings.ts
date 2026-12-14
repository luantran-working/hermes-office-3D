/**
 * Pure derivations that turn the raw 3D-display settings into values the
 * renderer consumes. Keeping them here (instead of in JSX) makes the mapping
 * unit-testable and keeps LabScene free of clamp/format logic.
 */

/** Defaults mirror DEFAULT_LAB_SETTINGS — tests assert they stay in sync. */
export const DEFAULT_CAMERA_ROTATE_SPEED = 0.65;
export const DEFAULT_CAMERA_FOCUS_SPEED = 4.5;
export const DEFAULT_ZOOM_SENSITIVITY = 1;
export const DEFAULT_PITCH_LIMIT = 80;
export const DEFAULT_HUD_FONT_SCALE = 1;
export const DEFAULT_GLASS_OPACITY = 100;

/** Upper tilt (degree → rad). Slightly above straight-down keeps the pole stable. */
export const MIN_POLAR_ANGLE = 0.15;

export interface CameraTuning {
  cameraRotateSpeed: number;
  cameraFocusSpeed: number;
  zoomSensitivity: number;
  pitchLimit: number;
}

export interface CameraControlProps {
  autoRotateSpeed: number;
  zoomSpeed: number;
  maxPolarAngle: number;
  minPolarAngle: number;
}

export interface HudTuning {
  hudFontScale: number;
  glassOpacity: number;
}

export interface HudStyleVars {
  '--hud-font-scale': string;
  '--glass-alpha': string;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/**
 * OrbitControls props derived from settings. `pitchLimit` is the maximum
 * downward tilt in degrees; three.js measures polar angle from +Y, so it maps
 * directly onto `maxPolarAngle`.
 */
export function cameraControlProps(tuning: Partial<CameraTuning>): CameraControlProps {
  const autoRotateSpeed = clamp(
    tuning.cameraRotateSpeed,
    0.1,
    3,
    DEFAULT_CAMERA_ROTATE_SPEED
  );
  const zoomSpeed = clamp(tuning.zoomSensitivity, 0.2, 2, DEFAULT_ZOOM_SENSITIVITY);
  const pitchDegrees = clamp(tuning.pitchLimit, 30, 89, DEFAULT_PITCH_LIMIT);
  const maxPolarAngle = (pitchDegrees * Math.PI) / 180;
  return {
    autoRotateSpeed,
    zoomSpeed,
    maxPolarAngle,
    minPolarAngle: Math.min(MIN_POLAR_ANGLE, maxPolarAngle),
  };
}

/**
 * Per-frame lerp gain for the fly-to transition. `cameraFocusSpeed` is the
 * user-facing "how fast does the camera fly" knob: 1 glides, 4.5 is the old
 * feel, 12 snaps. `delta` is the frame time in seconds.
 */
export function cameraTransitionStep(cameraFocusSpeed: unknown, delta: number): number {
  const gain = clamp(cameraFocusSpeed, 1, 12, DEFAULT_CAMERA_FOCUS_SPEED);
  return Math.min(1, Math.max(0, delta) * gain);
}

/**
 * CSS custom properties applied on the app root. `.glass-panel` multiplies its
 * theme alpha by `--glass-alpha`; HUD typography multiplies px sizes by
 * `--hud-font-scale`.
 */
export function hudStyleVars(tuning: Partial<HudTuning>): HudStyleVars {
  const fontScale = clamp(tuning.hudFontScale, 0.85, 1.25, DEFAULT_HUD_FONT_SCALE);
  const glassOpacity = clamp(tuning.glassOpacity, 30, 100, DEFAULT_GLASS_OPACITY);
  return {
    '--hud-font-scale': fontScale.toFixed(2),
    '--glass-alpha': (glassOpacity / 100).toFixed(2),
  };
}

/** Shadow-map edge in px and the dpr ceiling the scene may use. */
export interface DetailBudget {
  shadowMapSize: number;
  dpr: [number, number];
}

/**
 * `detailLevel` buys geometry budget: shadow resolution and the dpr ceiling.
 * The graphics-quality preset can still be stricter; the caller takes the
 * lower of the two.
 */
export function detailBudget(detailLevel: string | undefined): DetailBudget {
  if (detailLevel === 'low') return { shadowMapSize: 512, dpr: [1, 1] };
  if (detailLevel === 'medium') return { shadowMapSize: 1024, dpr: [1, 1.5] };
  return { shadowMapSize: 2048, dpr: [1, 2] };
}

/** Facts about one employee that decide whether an automatic bubble shows. */
export interface BubbleFacts {
  active: boolean;
  hasError: boolean;
  hasThought: boolean;
  onBreak: boolean;
}

/**
 * Automatic speech-bubble chatter. The manual "bubbles" toggle wins; otherwise
 * the density decides:
 *   low    → only errors and break chatter (a quiet office)
 *   medium → everyone who is working (the original behaviour)
 *   high   → also idle employees that still have a thought on screen
 */
export function shouldShowBubble(
  density: string | undefined,
  facts: BubbleFacts,
  showAll = false
): boolean {
  if (showAll) return true;
  if (facts.onBreak) return true;
  if (density === 'low') return facts.hasError;
  if (density === 'high') return facts.active || facts.hasError || facts.hasThought;
  return facts.active;
}
