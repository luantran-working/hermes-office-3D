import { memo, MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  AgentNode,
  CameraPreset,
  LabSnapshot,
  ThemeMode,
} from '../../types/hermes';
import {
  computeAgentPositions,
  CRON_STATION_POS,
  DeskPlacement,
  GATEWAY_CORE_POS,
} from '../../utils/labLayout';
import { Language } from '../../utils/i18n';
import {
  cameraControlProps,
  cameraTransitionStep,
  detailBudget,
  orthographic2DFrustum,
  type CameraControlProps,
} from '../../utils/cameraSettings';
import type {
  BubbleDensitySetting,
  CameraModeSetting,
  DetailLevelSetting,
} from '../../utils/settingsStorage';
import { LabEnvironment } from './LabEnvironment';
import { CelebrationFx, CelebrationTrigger } from './CelebrationFx';
import { LabPets } from './LabPets';
import { OutdoorEnvironment } from './OutdoorEnvironment';
import { WorkstationDesk } from './WorkstationDesk';
import { AgentCharacter } from './AgentCharacter';
import { DataFlowBeams } from './DataFlowBeams';

interface LabSceneProps {
  snapshot: LabSnapshot;
  theme: ThemeMode;
  lang: Language;
  selectedAgentId: string | null;
  projectFilter: string | null;
  onSelectAgent: (id: string | null) => void;
  onInspectTerminal: (id: string) => void;
  onFocusTelemetry: () => void;
  onFocusCron: () => void;
  onFocusKanban?: () => void;
  onFocusCore?: () => void;
  onInteractBookshelf?: () => void;
  onInteractSfx?: (kind: 'click' | 'coffee' | 'restroom' | 'cat' | 'dog' | 'core') => void;
  onAgentBreak?: (kind: 'coffee' | 'restroom', agent: AgentNode) => void;
  onRegisterCapture?: (fn: () => Promise<Blob | null>) => void;
  /** Fired once the WebGL renderer exists — used by the health overlay. */
  onSceneReady?: () => void;
  showAllBubbles: boolean;
  showDrone: boolean;
  showPets: boolean;
  showDecor: boolean;
  beamStyle?: 'laser' | 'neon' | 'off';
  followCam?: boolean;
  weather?: 'clear' | 'rain';
  livePositionsRef?: MutableRefObject<Map<string, THREE.Vector3>>;
  autoRotate: boolean;
  hideIdle: boolean;
  cameraPreset: CameraPreset;
  /** '3d' free orbit vs '2d' fixed orthographic top-down view. */
  cameraMode?: CameraModeSetting;
  maxDesks?: 8 | 12 | 20;
  showHudPanels?: boolean;
  cameraRotateSpeed?: number;
  cameraFocusSpeed?: number;
  zoomSensitivity?: number;
  pitchLimit?: number;
  detailLevel?: DetailLevelSetting;
  bubbleDensity?: BubbleDensitySetting;
  showMonitors?: boolean;
  quality?: 'high' | 'balanced' | 'lite';
  celebration?: CelebrationTrigger | null;
}

function ShadowAutoUpdate({ activeCount }: { activeCount: number }) {
  const { gl } = useThree();
  const lastRef = useRef(0);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
  }, [gl]);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    // Refresh shadows at ~5Hz when agents are active, ~1Hz when idle
    const interval = activeCount > 0 ? 0.2 : 1.0;
    if (t - lastRef.current >= interval) {
      lastRef.current = t;
      gl.shadowMap.needsUpdate = true;
    }
  });
  return null;
}

/**
 * Demand-loop driver (t_24ffbd06): with `frameloop="demand"` R3F only renders
 * on `invalidate()` — a bare demand loop would freeze the scene when idle
 * (orbit damping, pets, rain, camera transitions all stop because no one
 * invalidates). This driver ticks `invalidate()` at 60Hz when anything is
 * lively (active agent / orbiting / camera transition / auto-rotate) and
 * drops to ~15fps when fully idle.
 */
function FrameDriver({ lively }: { lively: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const id = window.setInterval(() => invalidate(), lively ? 1000 / 60 : 1000 / 15);
    return () => window.clearInterval(id);
  }, [lively, invalidate]);
  return null;
}

/**
 * 1Hz WebGL stats probe for the perf overlay (t_34dd1855). Writes
 * `window.__rendererStats` — read by PerfOverlay, zero prop drilling.
 */
function RendererStatsProbe() {
  const { gl } = useThree();
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const w = window as unknown as {
      __rendererStats?: { calls: number; triangles: number; geometries: number; textures: number };
      __rendererStatsAt?: number;
    };
    if (t - (w.__rendererStatsAt ?? 0) >= 1) {
      w.__rendererStatsAt = t;
      w.__rendererStats = {
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
      };
    }
  });
  return null;
}

/**
 * Registers the screenshot hook with the *live* R3F camera. The old onCreated
 * closure captured the initial perspective camera forever, so snapshots taken
 * in fixed-2D mode would render the 3D camera instead of what is on screen.
 */
function CaptureBridge({
  onRegisterCapture,
}: {
  onRegisterCapture?: (fn: () => Promise<Blob | null>) => void;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const latest = useRef({ gl, scene, camera });
  latest.current = { gl, scene, camera };
  useEffect(() => {
    onRegisterCapture?.(() => {
      return new Promise<Blob | null>((resolve) => {
        const current = latest.current;
        // Re-render synchronously then capture: works without preserveDrawingBuffer
        current.gl.render(current.scene, current.camera);
        current.gl.domElement.toBlob((blob) => resolve(blob), 'image/png');
      });
    });
  }, [onRegisterCapture]);
  return null;
}

/**
 * Free rectangle of the canvas not covered by the HUD (side rails on desktop,
 * bottom sheet on compact/portrait layouts). Measured from the live DOM so the
 * fixed-2D camera fits the lab into the visible middle instead of hiding desks
 * behind the panels. Returns undefined when the HUD is hidden or too cramped.
 */
function measure2DSafeRect(
  viewW: number,
  viewH: number
): { left: number; top: number; width: number; height: number } | undefined {
  if (typeof document === 'undefined' || viewW <= 0 || viewH <= 0) return undefined;
  const rectOf = (sel: string) => document.querySelector(sel)?.getBoundingClientRect();
  let left = 0;
  let top = 0;
  let right = viewW;
  let bottom = viewH;
  if (document.querySelector('.app-shell.compact')) {
    const topBar = rectOf('.top-bar');
    if (topBar && topBar.height > 0) top = Math.max(top, topBar.bottom + 4);
    const sheet = rectOf('.mobile-sheet-tabs') ?? rectOf('.mobile-sheet-body');
    if (sheet && sheet.height > 0) bottom = Math.min(bottom, sheet.top - 4);
  } else {
    const leftRail = rectOf('.left-rail');
    const rightRail = rectOf('.right-rail');
    const topBar = rectOf('.top-bar');
    const bottomBar = rectOf('.bottom-bar');
    if (leftRail && leftRail.width > 0) left = Math.max(left, leftRail.right + 6);
    if (rightRail && rightRail.width > 0) right = Math.min(right, rightRail.left - 6);
    if (topBar && topBar.height > 0) top = Math.max(top, topBar.bottom + 6);
    if (bottomBar && bottomBar.height > 0) bottom = Math.min(bottom, bottomBar.top - 6);
  }
  const width = right - left;
  const height = bottom - top;
  if (width < 160 || height < 160) return undefined;
  return { left, top, width, height };
}

function CameraRig({
  preset,
  mode,
  maxDesks,
  showHudPanels,
  contentMaxZ,
  selectedPlacement,
  selectedAgentId,
  followCam,
  livePositionsRef,
  autoRotate,
  cameraControls,
  focusSpeed,
  onActivityChange,
}: {
  preset: CameraPreset;
  mode: CameraModeSetting;
  maxDesks: 8 | 12 | 20;
  showHudPanels: boolean;
  /** Deepest desk currently placed in the scene (z + desk depth). */
  contentMaxZ: number;
  selectedPlacement: DeskPlacement | null;
  selectedAgentId: string | null;
  followCam: boolean;
  livePositionsRef: MutableRefObject<Map<string, THREE.Vector3>>;
  autoRotate: boolean;
  cameraControls: CameraControlProps;
  /** Settings → cameraFocusSpeed: how fast the fly-to transition completes. */
  focusSpeed: number;
  onActivityChange?: (active: boolean) => void;
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const set = useThree((s) => s.set);
  const invalidate = useThree((s) => s.invalidate);
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const perspRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoRef = useRef<THREE.OrthographicCamera | null>(null);
  const desiredPos = useRef(new THREE.Vector3(0, 9.6, 12.6));
  const desiredTarget = useRef(new THREE.Vector3(0, 0.8, 0.4));
  const lastTrackedAgentPos = useRef<THREE.Vector3 | null>(null);
  const transitioning = useRef(false);
  const safeRectRef = useRef<{ left: number; top: number; width: number; height: number } | undefined>(
    undefined
  );
  const fixed2DKeyRef = useRef('');

  // Canvas's default camera is perspective; remember it so 2D ↔ 3D swaps restore it.
  useEffect(() => {
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      perspRef.current = camera as THREE.PerspectiveCamera;
    }
  }, [camera]);

  // Fixed 2D view: orthographic top-down camera fitted to the free viewport area
  // and desk count. The HUD can appear a few seconds after boot (snapshot load)
  // or change with a settings toggle, so while in 2D mode the safe rect is
  // re-measured on a light 300ms poll until it settles.
  useEffect(() => {
    if (mode !== '2d') return;
    fixed2DKeyRef.current = '';

    const applyFixed2D = () => {
      const safe = showHudPanels ? measure2DSafeRect(size.width, size.height) : undefined;
      const safeKey = safe
        ? [safe.left, safe.top, safe.width, safe.height].map((n) => Math.round(n)).join(',')
        : 'full';
      const key = `${Math.round(size.width)}x${Math.round(size.height)}|${maxDesks}|${showHudPanels}|${Math.round(contentMaxZ * 4) / 4}|${safeKey}`;
      if (key === fixed2DKeyRef.current) return;
      fixed2DKeyRef.current = key;
      safeRectRef.current = safe;
      const frustum = orthographic2DFrustum(
        size.width,
        size.height,
        maxDesks,
        safe,
        contentMaxZ
      );
      let cam = orthoRef.current;
      if (!cam) {
        cam = new THREE.OrthographicCamera(
          frustum.left,
          frustum.right,
          frustum.top,
          frustum.bottom,
          0.1,
          200
        );
        orthoRef.current = cam;
      }
      cam.left = frustum.left;
      cam.right = frustum.right;
      cam.top = frustum.top;
      cam.bottom = frustum.bottom;
      cam.near = 0.1;
      cam.far = 200;
      cam.position.set(frustum.cameraX, 60, frustum.cameraZ);
      // World -Z = screen up: gateway core at the top, desks below.
      cam.up.set(0, 0, -1);
      cam.lookAt(frustum.cameraX, 0, frustum.cameraZ);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      transitioning.current = false;
      onActivityChange?.(false);
      if (camera !== cam) set({ camera: cam });
      invalidate();
    };

    applyFixed2D();
    const timer = window.setInterval(applyFixed2D, 300);
    return () => {
      window.clearInterval(timer);
      fixed2DKeyRef.current = '';
    };
  }, [
    mode,
    size.width,
    size.height,
    maxDesks,
    showHudPanels,
    contentMaxZ,
    camera,
    set,
    invalidate,
    onActivityChange,
  ]);

  // Back to 3D: restore the original perspective camera for OrbitControls.
  useEffect(() => {
    if (mode === '3d' && perspRef.current && camera !== perspRef.current) {
      set({ camera: perspRef.current });
      invalidate();
    }
  }, [mode, camera, set, invalidate]);

  useEffect(() => {
    // Fixed 2D camera ignores presets/auto-focus: the view never moves.
    if (mode === '2d') return;
    lastTrackedAgentPos.current = null;
    if (preset === 'overview') {
      desiredPos.current.set(0, 9.6, 12.6);
      desiredTarget.current.set(0, 0.8, 0.4);
    } else if (preset === 'top') {
      desiredPos.current.set(0, 17.5, 2.8);
      desiredTarget.current.set(0, 0, 1.5);
    } else if (preset === 'core') {
      desiredPos.current.set(0, 3.8, -0.3);
      desiredTarget.current.set(GATEWAY_CORE_POS[0], 1.4, GATEWAY_CORE_POS[2]);
    } else if (preset === 'telemetry') {
      desiredPos.current.set(4.8, 2.55, -1.6);
      desiredTarget.current.set(5.15, 2.05, -6.95);
    } else if (preset === 'cron') {
      desiredPos.current.set(4.6, 2.4, -2.5);
      desiredTarget.current.set(CRON_STATION_POS[0], 1.6, CRON_STATION_POS[2]);
    } else if (preset === 'kanban') {
      desiredPos.current.set(-4.3, 2.25, -1.6);
      desiredTarget.current.set(-9.42, 1.95, -1.6);
    } else if (preset === 'focus' && selectedPlacement) {
      const livePos =
        followCam && selectedAgentId ? livePositionsRef.current.get(selectedAgentId) : undefined;
      const fx = livePos ? livePos.x : selectedPlacement.position[0];
      const fz = livePos ? livePos.z : selectedPlacement.position[2];
      desiredPos.current.set(fx * 0.85, 3.3, fz + 3.4);
      desiredTarget.current.set(fx, 1.0, fz + 0.1);
      if (livePos) {
        lastTrackedAgentPos.current = livePos.clone();
      }
    }
    transitioning.current = true;
    onActivityChange?.(true);
  }, [preset, mode, selectedPlacement, selectedAgentId, followCam, livePositionsRef, onActivityChange]);

  useFrame((_, delta) => {
    if (mode === '2d' || !controlsRef.current) return;

    // Follow-Cam: smoothly track moving agent (e.g. walking to coffee bar / WC) without locking user orbit
    if (
      preset === 'focus' &&
      followCam &&
      selectedAgentId &&
      !transitioning.current
    ) {
      const livePos = livePositionsRef.current.get(selectedAgentId);
      if (livePos) {
        if (!lastTrackedAgentPos.current) {
          lastTrackedAgentPos.current = livePos.clone();
        }
        const dx = livePos.x - lastTrackedAgentPos.current.x;
        const dz = livePos.z - lastTrackedAgentPos.current.z;
        if (Math.abs(dx) + Math.abs(dz) > 0.002) {
          // Follow-cam tracks the walking employee with the same user-tuned
          // speed as the fly-to transition (cameraFocusSpeed).
          const shift = cameraTransitionStep(focusSpeed, delta * 1.22);
          controlsRef.current.target.x += dx * shift;
          controlsRef.current.target.z += dz * shift;
          camera.position.x += dx * shift;
          camera.position.z += dz * shift;
          lastTrackedAgentPos.current.x += dx * shift;
          lastTrackedAgentPos.current.z += dz * shift;
          controlsRef.current.update();
        }
      }
    }

    if (!transitioning.current) return;
    const step = cameraTransitionStep(focusSpeed, delta);
    camera.position.lerp(desiredPos.current, step);
    controlsRef.current.target.lerp(desiredTarget.current, step);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPos.current) < 0.08 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.08
    ) {
      transitioning.current = false;
      onActivityChange?.(false);
    }
  });

  // Verification hook (same convention as `window.__rendererStats`): read the
  // *live* OrbitControls values so a screenshot/console check can prove the
  // Settings sliders reach the renderer instead of trusting prop plumbing.
  useEffect(() => {
    const w = window as unknown as {
      __cameraDebug?: () => Record<string, number | boolean | string>;
    };
    w.__cameraDebug = () => {
      const controls = controlsRef.current;
      const target = controls?.target ?? new THREE.Vector3();
      const dx = camera.position.x - target.x;
      const dy = camera.position.y - target.y;
      const dz = camera.position.z - target.z;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera
        ? (camera as THREE.OrthographicCamera)
        : null;
      return {
        mode,
        projection: camera.type,
        cameraX: camera.position.x,
        cameraY: camera.position.y,
        cameraZ: camera.position.z,
        controls: Boolean(controls),
        orthoLeft: ortho?.left ?? Number.NaN,
        orthoRight: ortho?.right ?? Number.NaN,
        orthoTop: ortho?.top ?? Number.NaN,
        orthoBottom: ortho?.bottom ?? Number.NaN,
        safeLeft: safeRectRef.current?.left ?? Number.NaN,
        safeTop: safeRectRef.current?.top ?? Number.NaN,
        safeWidth: safeRectRef.current?.width ?? Number.NaN,
        safeHeight: safeRectRef.current?.height ?? Number.NaN,
        autoRotate: mode === '3d' && autoRotate,
        autoRotateSpeed: controls?.autoRotateSpeed ?? Number.NaN,
        zoomSpeed: controls?.zoomSpeed ?? Number.NaN,
        focusSpeed,
        maxPolarAngleDeg: ((controls?.maxPolarAngle ?? Number.NaN) * 180) / Math.PI,
        azimuthDeg: (Math.atan2(dx, dz) * 180) / Math.PI,
        polarDeg: (Math.acos(distance > 0 ? dy / distance : 1) * 180) / Math.PI,
        distance,
      };
    };
    return () => {
      delete w.__cameraDebug;
    };
  }, [mode, autoRotate, focusSpeed, camera]);

  // Fixed 2D mode: no controls at all — the camera never orbits, pans or zooms.
  if (mode === '2d') return null;

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      autoRotate={autoRotate}
      autoRotateSpeed={cameraControls.autoRotateSpeed}
      zoomSpeed={cameraControls.zoomSpeed}
      minDistance={2.8}
      maxDistance={38}
      maxPolarAngle={cameraControls.maxPolarAngle}
      minPolarAngle={cameraControls.minPolarAngle}
      onStart={() => {
        transitioning.current = false;
        onActivityChange?.(true);
      }}
      onEnd={() => {
        if (!transitioning.current) onActivityChange?.(false);
      }}
    />
  );
}

export const LabScene = memo(function LabScene({
  snapshot,
  theme,
  lang,
  selectedAgentId,
  projectFilter,
  onSelectAgent,
  onInspectTerminal,
  onFocusTelemetry,
  onFocusCron,
  onFocusKanban,
  onFocusCore,
  onInteractBookshelf,
  onInteractSfx,
  onAgentBreak,
  onRegisterCapture,
  onSceneReady,
  showAllBubbles,
  showDrone,
  showPets,
  showDecor,
  beamStyle = 'laser',
  followCam = true,
  weather = 'clear',
  livePositionsRef: externalLivePositionsRef,
  autoRotate,
  hideIdle,
  cameraPreset,
  cameraMode = '3d',
  maxDesks = 12,
  showHudPanels = true,
  cameraRotateSpeed,
  cameraFocusSpeed,
  zoomSensitivity,
  pitchLimit,
  detailLevel = 'high',
  bubbleDensity = 'medium',
  showMonitors = true,
  quality = 'high',
  celebration = null,
}: LabSceneProps) {
  const restroomOccupiedRef = useRef(false);
  const internalLivePositionsRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const livePositionsRef = externalLivePositionsRef ?? internalLivePositionsRef;
  const lite = quality === 'lite';
  const balanced = quality === 'balanced';
  // Drop to dpr=1 while the user orbits or the camera transitions (t_19c2a005)
  const [interacting, setInteracting] = useState(false);
  // detailLevel (Settings → Bàn làm việc) buys shadow resolution + dpr headroom;
  // lite/balanced graphics quality stays stricter when it is lower.
  const detail = useMemo(() => detailBudget(detailLevel), [detailLevel]);
  const baseDpr = useMemo<[number, number] | number>(() => {
    if (lite || balanced) return 1;
    return detail.dpr[1] >= 2 ? detail.dpr : [detail.dpr[0], Math.min(1.5, detail.dpr[1])];
  }, [lite, balanced, detail]);
  const shadowMapSize = lite ? 512 : detail.shadowMapSize;

  // Verification hook: proves the detail level reaches the renderer (shadow map
  // edge + dpr budget), same convention as `window.__rendererStats`.
  useEffect(() => {
    (window as unknown as { __sceneDebug?: unknown }).__sceneDebug = {
      detailLevel,
      shadowMapSize,
      dpr: baseDpr,
      quality,
    };
  }, [detailLevel, shadowMapSize, baseDpr, quality]);
  const visibleAgents = useMemo(() => {
    return snapshot.agents.filter((a) => {
      if (projectFilter && a.project_name !== projectFilter) return false;
      if (!hideIdle) return true;
      return (
        a.id === selectedAgentId ||
        a.has_error ||
        a.status === 'thinking' ||
        a.status === 'tool_use' ||
        a.status === 'working'
      );
    });
  }, [snapshot.agents, hideIdle, projectFilter, selectedAgentId]);

  const placements = useMemo(
    () =>
      computeAgentPositions(visibleAgents, {
        retainIds: snapshot.agents.map((a) => a.id),
      }),
    // snapshot.agents array identity changes per tick; depend on a stable key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleAgents]
  );

  const selectedPlacement = selectedAgentId
    ? placements.get(selectedAgentId) ?? null
    : null;

  // Deepest desk actually placed right now (rows 4-5 exist when more agents are
  // live than the desk preset, e.g. 20 sessions on "12 desks"). The fixed 2D
  // camera must frame them instead of cropping the bottom rows.
  const contentMaxZ = useMemo(() => {
    let maxZ = 0;
    for (const placement of placements.values()) {
      maxZ = Math.max(maxZ, placement.position[2] + 1.8);
    }
    return maxZ;
  }, [placements]);

  const activeCount = useMemo(
    () =>
      snapshot.agents.filter(
        (a: AgentNode) =>
          a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
      ).length,
    [snapshot.agents]
  );

  // Stable per-agent callbacks (t_4afcbdb9): inline arrows here would create
  // new fn identities every render and break memo() in desk/character rows.
  const handleSelectById = useCallback((id: string) => onSelectAgent(id), [onSelectAgent]);
  const handleInspectById = useCallback((id: string) => onInspectTerminal(id), [onInspectTerminal]);

  // Settings → OrbitControls props (clamping lives in the pure helper).
  const cameraControls = useMemo(
    () => cameraControlProps({ cameraRotateSpeed, zoomSensitivity, pitchLimit }),
    [cameraRotateSpeed, zoomSensitivity, pitchLimit]
  );

  const isDark = theme === 'dark';
  const bgColor = isDark ? '#040713' : '#93c5fd';

  return (
    <Canvas
      shadows={!lite}
      dpr={interacting ? 1 : baseDpr}
      frameloop="demand"
      gl={{ preserveDrawingBuffer: false, antialias: !lite }}
      camera={{ position: [0, 9.6, 12.6], fov: 44 }}
      onCreated={() => {
        onSceneReady?.();
      }}
      onPointerMissed={() => onSelectAgent(null)}
    >
      <CaptureBridge onRegisterCapture={onRegisterCapture} />
      <ShadowAutoUpdate activeCount={activeCount} />
      <FrameDriver lively={activeCount > 0 || interacting || autoRotate || celebration !== null || showDecor} />
      <RendererStatsProbe />
      <color attach="background" args={[bgColor]} />
      {/* 2D top-down sits 60 units above the floor: push fog past the camera far plane. */}
      <fog
        attach="fog"
        args={[
          bgColor,
          cameraMode === '2d' ? 200 : isDark ? 28 : 34,
          cameraMode === '2d' ? 400 : isDark ? 76 : 86,
        ]}
      />

      <ambientLight
        intensity={isDark ? 0.45 : 0.92}
        color={isDark ? '#cbd5e1' : '#ffffff'}
      />
      <hemisphereLight
        args={[isDark ? '#38bdf8' : '#e0f2fe', isDark ? '#0f172a' : '#65a864', isDark ? 0.45 : 0.72]}
      />
      <directionalLight
        position={isDark ? [12, 16, -12] : [-12, 18, -10]}
        intensity={isDark ? 0.95 : 1.95}
        color={isDark ? '#93c5fd' : '#fffbeb'}
        castShadow
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={1}
        shadow-camera-far={45}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
      />
      <pointLight
        position={[-5, 4.1, 1.5]}
        color="#38bdf8"
        intensity={isDark ? 2.4 : 0.6}
        distance={14}
      />
      <pointLight
        position={[5, 4.1, 1.5]}
        color="#818cf8"
        intensity={isDark ? 2.4 : 0.6}
        distance={14}
      />
      {isDark && (
        <pointLight
          position={[0, 4.1, 5.5]}
          color="#fde68a"
          intensity={1.5}
          distance={14}
        />
      )}

      <CameraRig
        preset={cameraPreset}
        mode={cameraMode}
        maxDesks={maxDesks}
        showHudPanels={showHudPanels}
        contentMaxZ={contentMaxZ}
        selectedPlacement={selectedPlacement}
        selectedAgentId={selectedAgentId}
        followCam={followCam}
        livePositionsRef={livePositionsRef}
        autoRotate={autoRotate}
        cameraControls={cameraControls}
        focusSpeed={cameraFocusSpeed ?? 4.5}
        onActivityChange={setInteracting}
      />

      <OutdoorEnvironment theme={theme} weather={weather} />

      <LabEnvironment
        gateway={snapshot.gateway}
        hostMetrics={snapshot.host_metrics}
        activeCount={activeCount}
        agents={snapshot.agents}
        kanbanTasks={snapshot.kanban_tasks}
        cronJobs={snapshot.cron_jobs}
        stats={snapshot.stats}
        theme={theme}
        lang={lang}
        showDrone={showDrone}
        showDecor={showDecor}
        restroomOccupiedRef={restroomOccupiedRef}
        onFocusTelemetry={onFocusTelemetry}
        onFocusCron={onFocusCron}
        onFocusKanban={onFocusKanban}
        onFocusCore={onFocusCore}
        onInteractBookshelf={onInteractBookshelf}
        onInteractStation={(st) => onInteractSfx?.(st)}
      />

      {visibleAgents.map((agent) => {
        const placement = placements.get(agent.id);
        if (!placement) return null;
        const parentPlacement = agent.parent_session_id
          ? placements.get(agent.parent_session_id) ?? null
          : null;
        const isSelected = agent.id === selectedAgentId;
        return (
          <group key={agent.id}>
            <WorkstationDesk
              agent={agent}
              placement={placement}
              selected={isSelected}
              theme={theme}
              lang={lang}
              showMonitors={showMonitors}
              onSelect={handleSelectById}
              onDoubleClick={handleInspectById}
            />
            <AgentCharacter
              agent={agent}
              placement={placement}
              parentPlacement={parentPlacement}
              selected={isSelected}
              showBubble={showAllBubbles}
              bubbleDensity={bubbleDensity}
              lang={lang}
              restroomOccupiedRef={restroomOccupiedRef}
              livePositionsRef={livePositionsRef}
              onBreakEvent={onAgentBreak}
              onSelect={handleSelectById}
              onDoubleClick={handleInspectById}
            />
          </group>
        );
      })}

      <DataFlowBeams
        flows={snapshot.flows}
        placements={placements}
        style={beamStyle}
        hasActiveCron={snapshot.cron_jobs.some((j) => j.enabled)}
        hasActiveKanban={snapshot.kanban_tasks.some(
          (k) => k.status === 'in_progress' || k.status === 'running'
        )}
      />

      {showPets && <LabPets theme={theme} onInteractPet={(pet) => onInteractSfx?.(pet)} />}

      {celebration && <CelebrationFx trigger={celebration} quality={quality} />}
    </Canvas>
  );
});
