import { useEffect, useMemo, useRef } from 'react';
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
import { WorkstationDesk } from './WorkstationDesk';
import { AgentCharacter } from './AgentCharacter';
import { DataFlowBeams } from './DataFlowBeams';

interface LabSceneProps {
  snapshot: LabSnapshot;
  theme: ThemeMode;
  lang: Language;
  selectedAgentId: string | null;
  onSelectAgent: (id: string | null) => void;
  onFocusTelemetry: () => void;
  onFocusCron: () => void;
  showAllBubbles: boolean;
  showDrone: boolean;
  autoRotate: boolean;
  hideIdle: boolean;
  cameraPreset: CameraPreset;
}

function CameraRig({
  preset,
  selectedPlacement,
  autoRotate,
}: {
  preset: CameraPreset;
  selectedPlacement: DeskPlacement | null;
  autoRotate: boolean;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const desiredPos = useRef(new THREE.Vector3(0, 9.6, 12.6));
  const desiredTarget = useRef(new THREE.Vector3(0, 0.8, 0.4));
  const transitioning = useRef(false);

  useEffect(() => {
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
    } else if (preset === 'focus' && selectedPlacement) {
      const [x, , z] = selectedPlacement.position;
      desiredPos.current.set(x * 0.85, 3.3, z + 3.4);
      desiredTarget.current.set(x, 1.0, z + 0.1);
    }
    transitioning.current = true;
  }, [preset, selectedPlacement]);

  useFrame((_, delta) => {
    if (!transitioning.current || !controlsRef.current) return;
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
      maxDistance={28}
      maxPolarAngle={Math.PI / 2 - 0.05}
      onStart={() => {
        transitioning.current = false;
      }}
    />
  );
}

export function LabScene({
  snapshot,
  theme,
  lang,
  selectedAgentId,
  onSelectAgent,
  onFocusTelemetry,
  onFocusCron,
  showAllBubbles,
  showDrone,
  autoRotate,
  hideIdle,
  cameraPreset,
}: LabSceneProps) {
  const visibleAgents = useMemo(() => {
    if (!hideIdle) return snapshot.agents;
    return snapshot.agents.filter(
      (a) =>
        a.id === selectedAgentId ||
        a.has_error ||
        a.status === 'thinking' ||
        a.status === 'tool_use' ||
        a.status === 'working'
    );
  }, [snapshot.agents, hideIdle, selectedAgentId]);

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
  const bgColor = isDark ? '#050814' : '#cfe0f0';

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [0, 9.6, 12.6], fov: 44 }}
      onPointerMissed={() => onSelectAgent(null)}
    >
      <color attach="background" args={[bgColor]} />
      <fog attach="fog" args={[bgColor, isDark ? 20 : 24, isDark ? 42 : 48]} />

      <ambientLight
        intensity={isDark ? 0.48 : 0.88}
        color={isDark ? '#cbd5e1' : '#ffffff'}
      />
      <hemisphereLight
        args={[isDark ? '#38bdf8' : '#e0f2fe', isDark ? '#0f172a' : '#94a3b8', isDark ? 0.45 : 0.7]}
      />
      <directionalLight
        position={[8, 14, 9]}
        intensity={isDark ? 1.35 : 1.75}
        color={isDark ? '#f8fafc' : '#fffbeb'}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={38}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
      />
      <pointLight
        position={[-5, 4.5, 1.5]}
        color="#38bdf8"
        intensity={isDark ? 1.8 : 0.6}
        distance={12}
      />
      <pointLight
        position={[5, 4.5, 1.5]}
        color="#818cf8"
        intensity={isDark ? 1.8 : 0.6}
        distance={12}
      />

      <CameraRig
        preset={cameraPreset}
        selectedPlacement={selectedPlacement}
        autoRotate={autoRotate}
      />

      <LabEnvironment
        gateway={snapshot.gateway}
        activeCount={activeCount}
        agents={snapshot.agents}
        kanbanTasks={snapshot.kanban_tasks}
        cronJobs={snapshot.cron_jobs}
        stats={snapshot.stats}
        theme={theme}
        lang={lang}
        showDrone={showDrone}
        onFocusTelemetry={onFocusTelemetry}
        onFocusCron={onFocusCron}
      />

      {visibleAgents.map((agent) => {
        const placement = placements.get(agent.id);
        if (!placement) return null;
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
            />
            <AgentCharacter
              agent={agent}
              placement={placement}
              selected={isSelected}
              showBubble={showAllBubbles}
              lang={lang}
              onSelect={(id) => onSelectAgent(id)}
            />
          </group>
        );
      })}

      <DataFlowBeams flows={snapshot.flows} placements={placements} />
    </Canvas>
  );
}
