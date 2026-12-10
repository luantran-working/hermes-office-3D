import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import * as THREE from 'three';
import { ThemeMode } from '../../types/hermes';

interface OutdoorEnvironmentProps {
  theme: ThemeMode;
  weather?: 'clear' | 'rain';
}

function OutdoorRain({ isDark }: { isDark: boolean }) {
  const drops = useMemo(
    () =>
      Array.from({ length: 160 }, (_, i) => ({
        x: ((i * 73) % 44) - 22,
        y: (i * 19) % 14,
        z: ((i * 59) % 34) - 14,
        speed: 11 + (i % 5) * 1.8,
      })),
    []
  );
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();
    drops.forEach((d, idx) => {
      // Keep rain outside the lab roof footprint ([-10..10], [-7.5..15.5])
      let rx = d.x;
      const rz = d.z;
      if (Math.abs(rx) < 10.3 && rz > -7.5 && rz < 15.8) {
        rx = rx < 0 ? -11.4 - (idx % 6) : 11.4 + (idx % 6);
      }
      const ry = 14 - ((d.y + t * d.speed) % 14);
      dummy.position.set(rx + (14 - ry) * 0.04, ry, rz);
      dummy.rotation.set(0, 0, -0.06);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, drops.length]}>
      <boxGeometry args={[0.02, 0.45, 0.02]} />
      <meshBasicMaterial
        color={isDark ? '#7dd3fc' : '#bae6fd'}
        transparent
        opacity={isDark ? 0.48 : 0.62}
      />
    </instancedMesh>
  );
}

function PineTree({
  position,
  scale = 1,
  isDark,
}: {
  position: [number, number, number];
  scale?: number;
  isDark: boolean;
}) {
  const leafColor1 = isDark ? '#0f3d2e' : '#2d7a47';
  const leafColor2 = isDark ? '#14533e' : '#3a9458';
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.22, 1.1, 8]} />
        <meshStandardMaterial color={isDark ? '#3b2618' : '#6b4423'} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.45, 0]} castShadow>
        <coneGeometry args={[0.95, 1.4, 8]} />
        <meshStandardMaterial color={leafColor1} roughness={0.8} />
      </mesh>
      <mesh position={[0, 2.25, 0]} castShadow>
        <coneGeometry args={[0.75, 1.25, 8]} />
        <meshStandardMaterial color={leafColor2} roughness={0.8} />
      </mesh>
      <mesh position={[0, 2.95, 0]} castShadow>
        <coneGeometry args={[0.5, 1.0, 8]} />
        <meshStandardMaterial color={leafColor1} roughness={0.8} />
      </mesh>
    </group>
  );
}

function RoundTree({
  position,
  scale = 1,
  isDark,
  variant = 'green',
}: {
  position: [number, number, number];
  scale?: number;
  isDark: boolean;
  variant?: 'green' | 'sakura';
}) {
  const c1 =
    variant === 'sakura'
      ? isDark
        ? '#702459'
        : '#f472b6'
      : isDark
        ? '#144534'
        : '#348c51';
  const c2 =
    variant === 'sakura'
      ? isDark
        ? '#9d174d'
        : '#f9a8d4'
      : isDark
        ? '#1b5e46'
        : '#4ade80';

  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.75, 0]} castShadow>
        <cylinderGeometry args={[0.13, 0.2, 1.5, 8]} />
        <meshStandardMaterial color={isDark ? '#3f2a1d' : '#785032'} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.9, 0]} castShadow>
        <dodecahedronGeometry args={[0.85, 1]} />
        <meshStandardMaterial color={c1} roughness={0.75} />
      </mesh>
      <mesh position={[-0.45, 1.65, 0.25]} castShadow>
        <dodecahedronGeometry args={[0.55, 1]} />
        <meshStandardMaterial color={c2} roughness={0.75} />
      </mesh>
      <mesh position={[0.45, 1.72, -0.2]} castShadow>
        <dodecahedronGeometry args={[0.58, 1]} />
        <meshStandardMaterial color={c1} roughness={0.75} />
      </mesh>
    </group>
  );
}

function StreetLamp({
  position,
  isDark,
  withLight = false,
}: {
  position: [number, number, number];
  isDark: boolean;
  withLight?: boolean;
}) {
  return (
    <group position={position}>
      {/* Base & Post */}
      <mesh position={[0, 0.1, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.16, 0.2, 10]} />
        <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.75, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.075, 3.2, 10]} />
        <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.3} />
      </mesh>
      {/* Lamp Head */}
      <mesh position={[0, 3.4, 0]}>
        <cylinderGeometry args={[0.26, 0.18, 0.14, 12]} />
        <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.2} />
      </mesh>
      {/* Glowing Bulb */}
      <mesh position={[0, 3.28, 0]}>
        <sphereGeometry args={[0.14, 14, 14]} />
        <meshStandardMaterial
          color={isDark ? '#fde68a' : '#e2e8f0'}
          emissive={isDark ? '#f59e0b' : '#000000'}
          emissiveIntensity={isDark ? 2.4 : 0}
        />
      </mesh>
      {isDark && withLight && (
        <pointLight
          position={[0, 3.1, 0]}
          color="#fbbf24"
          intensity={3.2}
          distance={11}
          decay={1.8}
        />
      )}
    </group>
  );
}

function GardenBollard({
  position,
  isDark,
}: {
  position: [number, number, number];
  isDark: boolean;
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.28, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.08, 0.56, 10]} />
        <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.075, 0.075, 0.1, 10]} />
        <meshStandardMaterial
          color={isDark ? '#38bdf8' : '#cbd5e1'}
          emissive={isDark ? '#0ea5e9' : '#000000'}
          emissiveIntensity={isDark ? 1.8 : 0}
        />
      </mesh>
    </group>
  );
}

function ParkBench({
  position,
  rotationY = 0,
  isDark,
}: {
  position: [number, number, number];
  rotationY?: number;
  isDark: boolean;
}) {
  const wood = isDark ? '#5c3d28' : '#9a653f';
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[1.6, 0.08, 0.52]} />
        <meshStandardMaterial color={wood} roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.72, 0.22]} rotation={[-0.15, 0, 0]} castShadow>
        <boxGeometry args={[1.6, 0.42, 0.07]} />
        <meshStandardMaterial color={wood} roughness={0.75} />
      </mesh>
      {[-0.65, 0.65].map((bx, i) => (
        <mesh key={i} position={[bx, 0.21, 0]} castShadow>
          <boxGeometry args={[0.08, 0.42, 0.48]} />
          <meshStandardMaterial color="#1e293b" metalness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

function DriftingCloud({
  initialPos,
  speed,
  scale = 1,
}: {
  initialPos: [number, number, number];
  speed: number;
  scale?: number;
}) {
  const ref = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const span = 76;
    const x = ((initialPos[0] + clock.getElapsedTime() * speed + span / 2) % span) - span / 2;
    ref.current.position.x = x;
  });

  return (
    <group ref={ref} position={initialPos} scale={scale}>
      <mesh position={[0, 0, 0]}>
        <dodecahedronGeometry args={[1.6, 1]} />
        <meshStandardMaterial color="#ffffff" roughness={0.95} />
      </mesh>
      <mesh position={[-1.3, -0.25, 0.2]}>
        <dodecahedronGeometry args={[1.15, 1]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.95} />
      </mesh>
      <mesh position={[1.35, -0.2, -0.1]}>
        <dodecahedronGeometry args={[1.25, 1]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.95} />
      </mesh>
    </group>
  );
}

function NightFireflies() {
  const groupRef = useRef<THREE.Group>(null);
  const motes = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
        baseX: (i % 2 === 0 ? -1 : 1) * (11.5 + (i % 6) * 1.9),
        baseY: 0.9 + (i % 4) * 0.55,
        baseZ: -6 + (i % 8) * 2.3,
        phase: i * 0.73,
      })),
    []
  );

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const t = clock.getElapsedTime();
    groupRef.current.children.forEach((child, i) => {
      const m = motes[i];
      if (!m) return;
      child.position.x = m.baseX + Math.sin(t * 0.8 + m.phase) * 0.6;
      child.position.y = m.baseY + Math.sin(t * 1.4 + m.phase) * 0.35;
      child.position.z = m.baseZ + Math.cos(t * 0.7 + m.phase) * 0.6;
    });
  });

  return (
    <group ref={groupRef}>
      {motes.map((m, idx) => (
        <mesh key={idx} position={[m.baseX, m.baseY, m.baseZ]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial
            color="#fde047"
            emissive="#facc15"
            emissiveIntensity={2.2}
          />
        </mesh>
      ))}
    </group>
  );
}

function CitySkyline({ isDark }: { isDark: boolean }) {
  const buildings = useMemo(
    () => [
      { x: -24, z: -26, w: 3.4, h: 11, d: 3.4, accent: '#38bdf8' },
      { x: -18, z: -28, w: 4.2, h: 15, d: 3.8, accent: '#818cf8' },
      { x: -11.5, z: -25, w: 3.2, h: 9.5, d: 3.0, accent: '#34d399' },
      { x: -5, z: -30, w: 4.8, h: 18, d: 4.0, accent: '#38bdf8' },
      { x: 2.5, z: -27, w: 3.8, h: 13.5, d: 3.4, accent: '#818cf8' },
      { x: 9.5, z: -29, w: 4.5, h: 16.5, d: 3.8, accent: '#fbbf24' },
      { x: 16.5, z: -25, w: 3.6, h: 11.5, d: 3.2, accent: '#38bdf8' },
      { x: 23, z: -27, w: 4.0, h: 14.0, d: 3.6, accent: '#34d399' },
    ],
    []
  );

  return (
    <group>
      {buildings.map((b, idx) => (
        <group key={idx} position={[b.x, b.h / 2 - 0.1, b.z]}>
          <mesh receiveShadow>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial
              color={isDark ? '#0b1326' : '#cbd5e1'}
              roughness={0.6}
              metalness={0.35}
            />
          </mesh>
          {/* Rooftop beacon */}
          <mesh position={[0, b.h / 2 + 0.15, 0]}>
            <boxGeometry args={[b.w * 0.65, 0.12, b.d * 0.65]} />
            <meshStandardMaterial
              color={b.accent}
              emissive={b.accent}
              emissiveIntensity={isDark ? 1.4 : 0.15}
            />
          </mesh>
          {/* Lit window bands at night */}
          {isDark &&
            [-0.32, -0.1, 0.12, 0.34].map((ry, wi) => (
              <mesh key={wi} position={[0, b.h * ry, b.d / 2 + 0.02]}>
                <planeGeometry args={[b.w * 0.72, 0.35]} />
                <meshStandardMaterial
                  color={b.accent}
                  emissive={b.accent}
                  emissiveIntensity={wi % 2 === 0 ? 0.9 : 0.45}
                />
              </mesh>
            ))}
        </group>
      ))}
    </group>
  );
}

export const OutdoorEnvironment = memo(function OutdoorEnvironment({
  theme,
  weather = 'clear',
}: OutdoorEnvironmentProps) {
  const isDark = theme === 'dark';

  const lawnColor = isDark ? '#0c1c16' : '#65a864';
  const terraceColor = isDark ? '#141d2e' : '#cbd5e1';
  const pathColor = isDark ? '#1a2436' : '#b8c5d6';

  return (
    <group>
      {/* Sky Celestial Bodies & Stars */}
      {isDark ? (
        <>
          <Stars
            radius={55}
            depth={25}
            count={1800}
            factor={3.2}
            saturation={0.2}
            fade
            speed={0.4}
          />
          {/* Glowing Moon */}
          <group position={[18, 19, -26]}>
            <mesh>
              <sphereGeometry args={[1.65, 24, 24]} />
              <meshStandardMaterial
                color="#e0f2fe"
                emissive="#bae6fd"
                emissiveIntensity={1.5}
              />
            </mesh>
            <pointLight color="#93c5fd" intensity={1.8} distance={60} />
          </group>
          <NightFireflies />
        </>
      ) : (
        <>
          {/* Bright Daylight Sun & Drifting Clouds */}
          <mesh position={[-18, 22, -26]}>
            <sphereGeometry args={[2.1, 24, 24]} />
            <meshStandardMaterial
              color="#fef08a"
              emissive="#fde047"
              emissiveIntensity={1.6}
            />
          </mesh>
          <DriftingCloud initialPos={[-22, 14, -18]} speed={0.45} scale={1.1} />
          <DriftingCloud initialPos={[4, 16, -22]} speed={0.32} scale={1.35} />
          <DriftingCloud initialPos={[24, 13, -15]} speed={0.52} scale={0.95} />
        </>
      )}

      {/* Surrounding Green Campus Meadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 2]} receiveShadow>
        <planeGeometry args={[110, 110]} />
        <meshStandardMaterial color={lawnColor} roughness={0.95} />
      </mesh>

      {/* Exterior Stone Terrace Perimeter around the Lab */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 3.8]} receiveShadow>
        <planeGeometry args={[23.2, 27.2]} />
        <meshStandardMaterial color={terraceColor} roughness={0.8} metalness={0.12} />
      </mesh>

      {/* Exterior Garden Walkways (Left, Right, Back Promenade) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-15.5, -0.015, 2.2]} receiveShadow>
        <planeGeometry args={[2.4, 22]} />
        <meshStandardMaterial color={pathColor} roughness={0.85} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[15.5, -0.015, 2.2]} receiveShadow>
        <planeGeometry args={[2.4, 22]} />
        <meshStandardMaterial color={pathColor} roughness={0.85} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, -10.8]} receiveShadow>
        <planeGeometry args={[33, 2.4]} />
        <meshStandardMaterial color={pathColor} roughness={0.85} />
      </mesh>

      {/* Left Courtyard Pond & Stepping Stones */}
      <group position={[-13.0, 0, -2.5]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
          <circleGeometry args={[2.3, 28]} />
          <meshStandardMaterial
            color={isDark ? '#082f49' : '#38bdf8'}
            emissive={isDark ? '#0369a1' : '#0284c7'}
            emissiveIntensity={isDark ? 0.55 : 0.2}
            roughness={0.12}
            metalness={0.75}
          />
        </mesh>
        {/* Pond Stone Border */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
          <ringGeometry args={[2.25, 2.52, 28]} />
          <meshStandardMaterial color={isDark ? '#334155' : '#94a3b8'} roughness={0.9} />
        </mesh>
      </group>

      {/* Decorative Garden Boulders */}
      {[
        [-11.8, 0.25, 4.5, 0.45],
        [-12.5, 0.18, 5.1, 0.3],
        [12.2, 0.24, 6.0, 0.42],
        [11.7, 0.16, 6.6, 0.28],
      ].map(([rx, ry, rz, rr], i) => (
        <mesh key={i} position={[rx, ry, rz]} castShadow>
          <dodecahedronGeometry args={[rr, 0]} />
          <meshStandardMaterial color={isDark ? '#334155' : '#94a3b8'} roughness={0.9} />
        </mesh>
      ))}

      {/* Park Benches */}
      <ParkBench position={[13.2, 0, -1.2]} rotationY={-Math.PI / 2} isDark={isDark} />
      <ParkBench position={[-13.2, 0, 6.8]} rotationY={Math.PI / 2} isDark={isDark} />

      {/* Trees Left Wing (visible through left glass wall) */}
      <PineTree position={[-12.2, 0, -7.2]} scale={1.15} isDark={isDark} />
      <RoundTree position={[-14.5, 0, -5.8]} scale={1.05} isDark={isDark} variant="sakura" />
      <PineTree position={[-13.0, 0, 1.5]} scale={0.95} isDark={isDark} />
      <RoundTree position={[-12.2, 0, 3.6]} scale={1.1} isDark={isDark} />
      <PineTree position={[-14.2, 0, 9.2]} scale={1.2} isDark={isDark} />
      <RoundTree position={[-11.8, 0, 11.8]} scale={0.95} isDark={isDark} variant="sakura" />

      {/* Trees Right Wing (visible through right glass wall) */}
      <RoundTree position={[12.5, 0, -7.0]} scale={1.15} isDark={isDark} variant="sakura" />
      <PineTree position={[14.8, 0, -4.5]} scale={1.2} isDark={isDark} />
      <RoundTree position={[12.8, 0, 1.8]} scale={1.05} isDark={isDark} />
      <PineTree position={[14.4, 0, 4.2]} scale={0.95} isDark={isDark} />
      <RoundTree position={[12.4, 0, 8.8]} scale={1.15} isDark={isDark} />
      <PineTree position={[14.2, 0, 11.6]} scale={1.1} isDark={isDark} />

      {/* Trees Behind Back Panoramic Window */}
      <PineTree position={[-8.5, 0, -12.8]} scale={1.25} isDark={isDark} />
      <RoundTree position={[-4.2, 0, -13.6]} scale={1.15} isDark={isDark} variant="sakura" />
      <PineTree position={[0.5, 0, -14.2]} scale={1.3} isDark={isDark} />
      <RoundTree position={[5.6, 0, -13.2]} scale={1.1} isDark={isDark} />
      <PineTree position={[9.8, 0, -12.6]} scale={1.2} isDark={isDark} />

      {/* Exterior Street Lamps (light up automatically at Night!) */}
      <StreetLamp position={[-11.2, 0, -4.5]} isDark={isDark} withLight />
      <StreetLamp position={[-11.2, 0, 5.5]} isDark={isDark} withLight />
      <StreetLamp position={[11.2, 0, -4.5]} isDark={isDark} withLight />
      <StreetLamp position={[11.2, 0, 5.5]} isDark={isDark} withLight />
      <StreetLamp position={[-5.8, 0, -9.8]} isDark={isDark} withLight />
      <StreetLamp position={[5.8, 0, -9.8]} isDark={isDark} />

      {/* Low Pathway Bollard Lights along Perimeter */}
      {[
        [-11.1, 0, -8.2],
        [-11.1, 0, 0.5],
        [-11.1, 0, 10.5],
        [11.1, 0, -8.2],
        [11.1, 0, 0.5],
        [11.1, 0, 10.5],
      ].map(([bx, by, bz], idx) => (
        <GardenBollard key={idx} position={[bx, by, bz]} isDark={isDark} />
      ))}

      {/* Distant Modern City / Tech Campus Skyline */}
      <CitySkyline isDark={isDark} />

      {/* Live 3D Outdoor Rain Effect */}
      {weather === 'rain' && <OutdoorRain isDark={isDark} />}
    </group>
  );
});
