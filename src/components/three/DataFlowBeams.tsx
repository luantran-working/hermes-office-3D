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
  style?: 'laser' | 'neon' | 'off';
}

function FlowBeam({
  start,
  end,
  color,
  active,
  speed,
  laser,
}: {
  start: THREE.Vector3;
  end: THREE.Vector3;
  color: string;
  active: boolean;
  speed: number;
  laser: boolean;
}) {
  const pulse1Ref = useRef<THREE.Mesh>(null);
  const pulse2Ref = useRef<THREE.Mesh>(null);
  // drei Line2 object — .material is the LineMaterial whose opacity we flicker
  const glowLineRef = useRef<{ material: THREE.Material | THREE.Material[] } | null>(null);

  // Memo on coordinates, not object identity: placements Map is rebuilt per tick
  const startKey = `${start.x.toFixed(2)},${start.y.toFixed(2)},${start.z.toFixed(2)}`;
  const endKey = `${end.x.toFixed(2)},${end.y.toFixed(2)},${end.z.toFixed(2)}`;

  const mid = useMemo(() => {
    const m = start.clone().add(end).multiplyScalar(0.5);
    m.y += 1.45;
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startKey, endKey]);

  const curve = useMemo(
    () => new THREE.QuadraticBezierCurve3(start, mid, end),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [startKey, endKey, mid]
  );

  useFrame(({ clock }) => {
    if (!active) return;
    const t = clock.getElapsedTime();
    const t1 = (t * speed) % 1;
    const t2 = (t1 + 0.5) % 1;
    if (pulse1Ref.current) {
      curve.getPoint(t1, pulse1Ref.current.position);
      if (laser) {
        const s = 1 + 0.25 * Math.sin(t * 18);
        pulse1Ref.current.scale.setScalar(s);
      }
    }
    if (pulse2Ref.current) {
      curve.getPoint(t2, pulse2Ref.current.position);
      if (laser) {
        const s = 1 + 0.25 * Math.sin(t * 18 + Math.PI);
        pulse2Ref.current.scale.setScalar(s);
      }
    }
    if (laser && glowLineRef.current) {
      const m = glowLineRef.current.material as THREE.LineBasicMaterial;
      if (m && typeof m.opacity === 'number') m.opacity = 0.32 + 0.1 * Math.sin(t * 14);
    }
  });

  if (laser) {
    return (
      <group>
        {/* Outer glow halo (additive) */}
        <QuadraticBezierLine
          ref={glowLineRef as never}
          start={start}
          mid={mid}
          end={end}
          color={color}
          lineWidth={active ? 5 : 2.5}
          transparent
          opacity={active ? 0.35 : 0.14}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
        {/* Hot white core */}
        <QuadraticBezierLine
          start={start}
          mid={mid}
          end={end}
          color={active ? '#ffffff' : color}
          lineWidth={active ? 1.6 : 1}
          transparent
          opacity={active ? 0.95 : 0.3}
        />
        {active && (
          <>
            <mesh ref={pulse1Ref}>
              <sphereGeometry args={[0.085, 12, 12]} />
              <meshBasicMaterial color="#ffffff" transparent opacity={0.95} />
            </mesh>
            <mesh ref={pulse2Ref}>
              <sphereGeometry args={[0.06, 10, 10]} />
              <meshBasicMaterial color={color} transparent opacity={0.9} />
            </mesh>
          </>
        )}
      </group>
    );
  }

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
  style = 'laser',
}: DataFlowBeamsProps) {
  const laser = style === 'laser';
  const coreVec = useMemo(
    () => new THREE.Vector3(GATEWAY_CORE_POS[0], 1.65, GATEWAY_CORE_POS[2]),
    []
  );
  const cronVec = useMemo(
    () => new THREE.Vector3(CRON_STATION_POS[0] - 0.3, 1.75, CRON_STATION_POS[2]),
    []
  );
  const kanbanVec = useMemo(() => new THREE.Vector3(-9.25, 1.95, -1.6), []);

  // Endpoint cache: placements Map identity changes every tick — reuse vectors
  // unless the desk actually moved, so FlowBeam curves don't rebuild.
  const endpointCache = useRef(new Map<string, THREE.Vector3>());
  const getEndpoint = (id: string): THREE.Vector3 | null => {
    if (id === 'gateway-core') return coreVec;
    const p = placements.get(id);
    if (!p) return null;
    const key = `${p.position[0].toFixed(2)},${p.position[2].toFixed(2)}`;
    const cacheKey = `${id}|${key}`;
    let v = endpointCache.current.get(cacheKey);
    if (!v) {
      v = new THREE.Vector3(p.position[0], 1.35, p.position[2]);
      endpointCache.current.set(cacheKey, v);
      if (endpointCache.current.size > 80) {
        const first = endpointCache.current.keys().next().value;
        if (first) endpointCache.current.delete(first);
      }
    }
    return v;
  };

  if (style === 'off') return null;

  return (
    <group>
      {hasActiveCron && (
        <FlowBeam start={cronVec} end={coreVec} color="#10b981" active speed={0.42} laser={laser} />
      )}
      {hasActiveKanban && (
        <FlowBeam start={kanbanVec} end={coreVec} color="#818cf8" active speed={0.36} laser={laser} />
      )}
      {flows.map((flow) => {
        const fromPos = getEndpoint(flow.from_id);
        const toPos = getEndpoint(flow.to_id);
        if (!fromPos || !toPos) return null;

        const color =
          flow.kind === 'delegation'
            ? '#f59e0b'
            : flow.kind === 'gateway_active'
              ? '#38bdf8'
              : '#10b981';

        return (
          <FlowBeam
            key={`${flow.from_id}->${flow.to_id}`}
            start={fromPos}
            end={toPos}
            color={color}
            active={flow.active}
            speed={flow.kind === 'delegation' ? 0.55 : 0.85}
            laser={laser}
          />
        );
      })}
    </group>
  );
});
