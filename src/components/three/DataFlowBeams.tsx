import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { QuadraticBezierLine } from '@react-three/drei';
import * as THREE from 'three';
import { AgentFlow } from '../../types/hermes';
import { CRON_STATION_POS, DeskPlacement, GATEWAY_CORE_POS } from '../../utils/labLayout';

interface DataFlowBeamsProps {
  flows: AgentFlow[];
  placements: Map<string, DeskPlacement>;
  hasActiveCron?: boolean;
  hasActiveKanban?: boolean;
}

function FlowBeam({
  start,
  end,
  color,
  active,
  speed,
}: {
  start: THREE.Vector3;
  end: THREE.Vector3;
  color: string;
  active: boolean;
  speed: number;
}) {
  const pulse1Ref = useRef<THREE.Mesh>(null);
  const pulse2Ref = useRef<THREE.Mesh>(null);

  const mid = useMemo(() => {
    const m = start.clone().add(end).multiplyScalar(0.5);
    m.y += 1.45;
    return m;
  }, [start, end]);

  const curve = useMemo(
    () => new THREE.QuadraticBezierCurve3(start, mid, end),
    [start, mid, end]
  );

  useFrame(({ clock }) => {
    if (!active) return;
    const t1 = (clock.getElapsedTime() * speed) % 1;
    const t2 = (t1 + 0.5) % 1;
    if (pulse1Ref.current) {
      curve.getPoint(t1, pulse1Ref.current.position);
    }
    if (pulse2Ref.current) {
      curve.getPoint(t2, pulse2Ref.current.position);
    }
  });

  return (
    <group>
      <QuadraticBezierLine
        start={start}
        mid={mid}
        end={end}
        color={color}
        lineWidth={active ? 2.2 : 1.1}
        transparent
        opacity={active ? 0.72 : 0.25}
        dashed={!active}
        dashScale={6}
      />
      {active && (
        <>
          <mesh ref={pulse1Ref}>
            <sphereGeometry args={[0.075, 12, 12]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive={color}
              emissiveIntensity={2.5}
            />
          </mesh>
          <mesh ref={pulse2Ref}>
            <sphereGeometry args={[0.055, 10, 10]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={2.0}
            />
          </mesh>
        </>
      )}
    </group>
  );
}

export const DataFlowBeams = memo(function DataFlowBeams({
  flows,
  placements,
  hasActiveCron = false,
  hasActiveKanban = false,
}: DataFlowBeamsProps) {
  const coreVec = useMemo(
    () => new THREE.Vector3(GATEWAY_CORE_POS[0], 1.65, GATEWAY_CORE_POS[2]),
    []
  );
  const cronVec = useMemo(
    () => new THREE.Vector3(CRON_STATION_POS[0] - 0.3, 1.75, CRON_STATION_POS[2]),
    []
  );
  const kanbanVec = useMemo(() => new THREE.Vector3(-9.25, 1.95, -1.6), []);

  return (
    <group>
      {hasActiveCron && (
        <FlowBeam start={cronVec} end={coreVec} color="#10b981" active speed={0.42} />
      )}
      {hasActiveKanban && (
        <FlowBeam start={kanbanVec} end={coreVec} color="#818cf8" active speed={0.36} />
      )}
      {flows.map((flow, idx) => {
        const fromPos =
          flow.from_id === 'gateway-core'
            ? coreVec
            : (() => {
                const p = placements.get(flow.from_id);
                return p
                  ? new THREE.Vector3(p.position[0], 1.35, p.position[2])
                  : null;
              })();

        const toPlacement = placements.get(flow.to_id);
        if (!fromPos || !toPlacement) return null;

        const toPos = new THREE.Vector3(
          toPlacement.position[0],
          1.35,
          toPlacement.position[2]
        );

        const color =
          flow.kind === 'delegation'
            ? '#f59e0b'
            : flow.kind === 'gateway_active'
              ? '#38bdf8'
              : '#10b981';

        return (
          <FlowBeam
            key={`${flow.from_id}-${flow.to_id}-${idx}`}
            start={fromPos}
            end={toPos}
            color={color}
            active={flow.active}
            speed={flow.kind === 'delegation' ? 0.55 : 0.85}
          />
        );
      })}
    </group>
  );
});
