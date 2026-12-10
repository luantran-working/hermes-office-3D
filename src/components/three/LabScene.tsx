import { memo, MutableRefObject, useEffect, useMemo, useRef } from 'react';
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
import { LabEnvironment } from './LabEnvironment';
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
  followCam?: boolean;
  weather?: 'clear' | 'rain';
  livePositionsRef?: MutableRefObject<Map<string, THREE.Vector3>>;
  autoRotate: boolean;
  hideIdle: boolean;
  cameraPreset: CameraPreset;
  quality?: 'high' | 'balanced' | 'lite';
}

function CameraRig({
  preset,
  selectedPlacement,
  selectedAgentId,
  followCam,
  livePositionsRef,
  autoRotate,
}: {
  preset: CameraPreset;
  selectedPlacement: DeskPlacement | null;
  selectedAgentId: string | null;
  followCam: boolean;
  livePositionsRef: MutableRefObject<Map<string, THREE.Vector3>>;
  autoRotate: boolean;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const desiredPos = useRef(new THREE.Vector3(0, 9.6, 12.6));
  const desiredTarget = useRef(new THREE.Vector3(0, 0.8, 0.4));
  const lastTrackedAgentPos = useRef<THREE.Vector3 | null>(null);
  const transitioning = useRef(false);

  useEffect(() => {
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
  }, [preset, selectedPlacement, selectedAgentId, followCam, livePositionsRef]);

  useFrame((_, delta) => {
    if (!controlsRef.current) return;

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
          const shift = Math.min(1, delta * 5.5);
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
    const step = Math.min(1, delta * 4.5);
    camera.position.lerp(desiredPos.current, step);
    controlsRef.current.target.lerp(desiredTarget.current, step);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPos.current) < 0.08 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.08
    ) {
      transitioning.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      autoRotate={autoRotate}
      autoRotateSpeed={0.65}
      minDistance={2.8}
      maxDistance={38}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => {
        transitioning.current = false;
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
  followCam = true,
  weather = 'clear',
  livePositionsRef: externalLivePositionsRef,
  autoRotate,
  hideIdle,
  cameraPreset,
  quality = 'high',
}: LabSceneProps) {
  const restroomOccupiedRef = useRef(false);
  const internalLivePositionsRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const livePositionsRef = externalLivePositionsRef ?? internalLivePositionsRef;
  const lite = quality === 'lite';
  const balanced = quality === 'balanced';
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
    () => computeAgentPositions(visibleAgents),
    [visibleAgents]
  );

  const selectedPlacement = selectedAgentId
    ? placements.get(selectedAgentId) ?? null
    : null;

  const activeCount = snapshot.agents.filter(
    (a: AgentNode) =>
      a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
  ).length;

  const isDark = theme === 'dark';
  const bgColor = isDark ? '#040713' : '#93c5fd';

  return (
    <Canvas
      shadows={!lite}
      dpr={lite ? 1 : balanced ? [1, 1.5] : [1, 2]}
      gl={{ preserveDrawingBuffer: true, antialias: !lite }}
      camera={{ position: [0, 9.6, 12.6], fov: 44 }}
      onCreated={({ gl }) => {
        onRegisterCapture?.(() => {
          return new Promise<Blob | null>((resolve) => {
            gl.domElement.toBlob((blob) => resolve(blob), 'image/png');
          });
        });
        onSceneReady?.();
      }}
      onPointerMissed={() => onSelectAgent(null)}
    >
      <color attach="background" args={[bgColor]} />
      <fog attach="fog" args={[bgColor, isDark ? 28 : 34, isDark ? 76 : 86]} />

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
        shadow-mapSize-width={lite || balanced ? 1024 : 2048}
        shadow-mapSize-height={lite || balanced ? 1024 : 2048}
        shadow-camera-near={1}
        shadow-camera-far={55}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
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
        selectedPlacement={selectedPlacement}
        selectedAgentId={selectedAgentId}
        followCam={followCam}
        livePositionsRef={livePositionsRef}
        autoRotate={autoRotate}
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
              onSelect={(id) => onSelectAgent(id)}
              onDoubleClick={(id) => onInspectTerminal(id)}
            />
            <AgentCharacter
              agent={agent}
              placement={placement}
              parentPlacement={parentPlacement}
              selected={isSelected}
              showBubble={showAllBubbles}
              lang={lang}
              restroomOccupiedRef={restroomOccupiedRef}
              livePositionsRef={livePositionsRef}
              onBreakEvent={onAgentBreak}
              onSelect={(id) => onSelectAgent(id)}
              onDoubleClick={(id) => onInspectTerminal(id)}
            />
          </group>
        );
      })}

      <DataFlowBeams
        flows={snapshot.flows}
        placements={placements}
        hasActiveCron={snapshot.cron_jobs.some((j) => j.enabled)}
        hasActiveKanban={snapshot.kanban_tasks.some(
          (k) => k.status === 'in_progress' || k.status === 'running'
        )}
      />

      {showPets && <LabPets theme={theme} onInteractPet={(pet) => onInteractSfx?.(pet)} />}
    </Canvas>
  );
});
