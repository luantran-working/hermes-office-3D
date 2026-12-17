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

/** World-space bounds of the lab for the fixed 2D top-down camera. */
export const LAB_2D_MIN_X = -10.2;
export const LAB_2D_MAX_X = 10.2;
export const LAB_2D_MIN_Z = -7.6;
/**
 * Deepest lab bound: the maxDesks floor split (same as Minimap2D) widened by
 * the actual placed desks — live snapshots can seat more agents than the desk
 * preset, so rows 4-5 must stay inside the fixed 2D frame.
 */
export function lab2DMaxZ(maxDesks: number, contentMaxZ = 0): number {
  return Math.max(maxDesks > 12 ? 14.2 : 8.2, contentMaxZ);
}

/** Unobstructed part of the canvas (CSS px from top-left), e.g. between HUD panels. */
export interface SafeViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Ortho2DFrustum {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** World-space centre of the lab bounds. */
  centerX: number;
  centerZ: number;
  /** Where the orthographic camera must sit in X/Z so the lab lands in the safe rect. */
  cameraX: number;
  cameraZ: number;
  halfWidth: number;
  halfHeight: number;
  /** World-to-pixel scale actually used (useful for tests/debug). */
  pxPerWorld: number;
}

/**
 * Frustum for the fixed 2D (2D cố định) camera: an orthographic top-down view
 * that always shows the whole lab floor. It fits both axes, so a portrait
 * viewport fits the lab width and reveals more of the floor vertically instead
 * of cropping the sides like the perspective overview does.
 *
 * When `safe` is passed (the part of the canvas not covered by HUD panels),
 * the lab is scaled and shifted so it sits inside that free rectangle instead
 * of disappearing behind the side rails / bottom sheet.
 */
export function orthographic2DFrustum(
  viewportWidth: number,
  viewportHeight: number,
  maxDesks = 12,
  safe?: SafeViewportRect,
  contentMaxZ = 0
): Ortho2DFrustum {
  const minX = LAB_2D_MIN_X;
  const maxX = LAB_2D_MAX_X;
  const minZ = LAB_2D_MIN_Z;
  const maxZ = lab2DMaxZ(maxDesks, contentMaxZ);
  const worldW = maxX - minX;
  const worldH = maxZ - minZ;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const validViewport =
    Number.isFinite(viewportWidth) &&
    Number.isFinite(viewportHeight) &&
    viewportWidth > 0 &&
    viewportHeight > 0;
  const vw = validViewport ? viewportWidth : 1;
  const vh = validViewport ? viewportHeight : 1;

  const safeValid =
    safe &&
    Number.isFinite(safe.left) &&
    Number.isFinite(safe.top) &&
    Number.isFinite(safe.width) &&
    Number.isFinite(safe.height) &&
    safe.width > 0 &&
    safe.height > 0;
  const sLeft = safeValid ? Math.max(0, safe!.left) : 0;
  const sTop = safeValid ? Math.max(0, safe!.top) : 0;
  const sRight = safeValid ? Math.min(vw, safe!.left + safe!.width) : vw;
  const sBottom = safeValid ? Math.min(vh, safe!.top + safe!.height) : vh;
  const safeW = sRight - sLeft > 1 ? sRight - sLeft : vw;
  const safeH = sBottom - sTop > 1 ? sBottom - sTop : vh;
  const safeCenterX = (sLeft + sRight) / 2;
  const safeCenterY = (sTop + sBottom) / 2;

  // pxPerWorld = size of one world unit in CSS px. Fit the whole lab in the
  // safe rect on both axes.
  const pxPerWorld = Math.min(safeW / worldW, safeH / worldH);
  const halfWidth = vw / 2 / pxPerWorld;
  const halfHeight = vh / 2 / pxPerWorld;

  // The lab centre must project to the safe-rect centre in NDC.
  const safeNdcX = (safeCenterX / vw) * 2 - 1;
  const safeNdcY = 1 - (safeCenterY / vh) * 2;
  const cameraX = centerX - safeNdcX * halfWidth;
  // Screen up is world -Z, so +Z is screen down → cameraZ shifts the other way.
  const cameraZ = centerZ + safeNdcY * halfHeight;

  return {
    left: -halfWidth,
    right: halfWidth,
    top: halfHeight,
    bottom: -halfHeight,
    centerX,
    centerZ,
    cameraX,
    cameraZ,
    halfWidth,
    halfHeight,
    pxPerWorld,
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
