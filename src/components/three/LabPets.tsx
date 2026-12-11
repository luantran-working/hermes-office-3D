import { memo, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { BubbleSprite } from './BubbleSprite';
import type { ThemeMode } from '../../types/hermes';

function sampleClosedLoop(
  curve: THREE.CatmullRomCurve3,
  t: number,
  posTarget: THREE.Vector3,
  tanTarget: THREE.Vector3
): { pos: THREE.Vector3; angle: number } {
  const u = ((t % 1) + 1) % 1;
  curve.getPointAt(u, posTarget);
  curve.getTangentAt(u, tanTarget);
  // Pet meshes face +Z locally, so atan2(tx, tz) aligns +Z with travel direction
  const angle = Math.atan2(tanTarget.x, tanTarget.z);
  return { pos: posTarget, angle };
}

const _dogPos = new THREE.Vector3();
const _dogTan = new THREE.Vector3();
const _catPos = new THREE.Vector3();
const _catTan = new THREE.Vector3();

function LabCat({
  theme = 'dark',
  onPetClick,
}: {
  theme?: ThemeMode;
  onPetClick?: () => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const legRefs = useRef<(THREE.Mesh | null)[]>([]);
  const [chirping, setChirping] = useState(false);
  const chirpRef = useRef(false);
  chirpRef.current = chirping;

  // Safe aisle & perimeter loop avoiding desks
  const waypoints = useMemo(
    () => [
      new THREE.Vector3(0, 0, -2.9),
      new THREE.Vector3(-1.35, 0, -1.5),
      new THREE.Vector3(-1.35, 0, 3.2),
      new THREE.Vector3(-0.3, 0, 6.8),
      new THREE.Vector3(1.2, 0, 5.2),
      new THREE.Vector3(1.35, 0, 0.4),
      new THREE.Vector3(0.9, 0, -2.8),
    ],
    []
  );

  const curve = useMemo(
    () => new THREE.CatmullRomCurve3(waypoints, true, 'catmullrom', 0.5),
    [waypoints]
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    // Periodically pause for 2 seconds every ~14 seconds to look around
    const cycle = t % 14;
    const isPausing = cycle > 11.5;
    const walkTime = Math.floor(t / 14) * 11.5 + Math.min(cycle, 11.5);
    const speedMul = theme === 'light' ? 1.0 : 0.72;
    const u = (walkTime * 0.022 * speedMul) % 1;

    const pos = curve.getPointAt(u, _catPos);
    curve.getTangentAt(u, _catTan);
    const heading = Math.atan2(_catTan.x, _catTan.z);

    const hopping = chirpRef.current ? Math.abs(Math.sin(t * 14)) * 0.16 : 0;

    if (groupRef.current) {
      groupRef.current.position.set(pos.x, hopping, pos.z);
      groupRef.current.rotation.y = heading;
    }

    if (tailRef.current) {
      tailRef.current.rotation.z = Math.sin(t * 4.2) * 0.28;
      tailRef.current.rotation.x = -0.35 + Math.cos(t * 2.5) * 0.12;
    }

    if (headRef.current) {
      headRef.current.rotation.y = isPausing ? Math.sin(t * 2.5) * 0.35 : Math.sin(t * 1.4) * 0.08;
      headRef.current.rotation.z = isPausing ? 0.12 : 0;
    }

    legRefs.current.forEach((leg, idx) => {
      if (!leg) return;
      if (isPausing) {
        leg.rotation.x = 0;
      } else {
        const phase = idx === 0 || idx === 3 ? 0 : Math.PI;
        leg.rotation.x = Math.sin(t * 9.5 + phase) * 0.45;
      }
    });
  });

  return (
    <group
      ref={groupRef}
      onClick={(e) => {
        e.stopPropagation();
        setChirping(true);
        onPetClick?.();
        window.setTimeout(() => setChirping(false), 2000);
      }}
    >
      {/* Body (Ginger/Orange Tabby Cat) */}
      <RoundedBox args={[0.2, 0.17, 0.36]} radius={0.07} position={[0, 0.19, 0]} castShadow>
        <meshStandardMaterial color="#f59e0b" roughness={0.65} />
      </RoundedBox>
      {/* Cream Belly Strip */}
      <RoundedBox args={[0.14, 0.06, 0.28]} radius={0.03} position={[0, 0.12, 0]}>
        <meshStandardMaterial color="#fef3c7" roughness={0.7} />
      </RoundedBox>
      {/* Cyan Collar */}
      <mesh position={[0, 0.23, 0.15]} rotation={[0.3, 0, 0]}>
        <torusGeometry args={[0.075, 0.014, 8, 16]} />
        <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.6} />
      </mesh>

      {/* Head */}
      <group ref={headRef} position={[0, 0.3, 0.19]}>
        <RoundedBox args={[0.18, 0.16, 0.17]} radius={0.06} castShadow>
          <meshStandardMaterial color="#f59e0b" roughness={0.65} />
        </RoundedBox>
        {/* Pointed Ears */}
        {[-0.055, 0.055].map((ex, i) => (
          <group key={i} position={[ex, 0.1, -0.01]}>
            <mesh castShadow>
              <coneGeometry args={[0.04, 0.085, 4]} />
              <meshStandardMaterial color="#d97706" roughness={0.7} />
            </mesh>
          </group>
        ))}
        {/* Eyes */}
        {[-0.042, 0.042].map((ex, i) => (
          <mesh key={i} position={[ex, 0.015, 0.086]}>
            <sphereGeometry args={[0.016, 8, 8]} />
            <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.6} />
          </mesh>
        ))}
        {/* Cute Nose */}
        <mesh position={[0, -0.015, 0.088]}>
          <sphereGeometry args={[0.013, 8, 8]} />
          <meshStandardMaterial color="#fb7185" />
        </mesh>
      </group>

      {/* Upright Swaying Tail */}
      <group ref={tailRef} position={[0, 0.24, -0.17]}>
        <RoundedBox args={[0.042, 0.24, 0.042]} radius={0.02} position={[0, 0.1, 0]} castShadow>
          <meshStandardMaterial color="#d97706" roughness={0.65} />
        </RoundedBox>
      </group>

      {/* 4 Articulated Legs */}
      {[
        [-0.065, 0.1, 0.11],
        [0.065, 0.1, 0.11],
        [-0.065, 0.1, -0.11],
        [0.065, 0.1, -0.11],
      ].map(([lx, ly, lz], idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            legRefs.current[idx] = el;
          }}
          position={[lx, ly, lz]}
          castShadow
        >
          <capsuleGeometry args={[0.025, 0.09, 4, 8]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.7} />
        </mesh>
      ))}

      <BubbleSprite
        title=""
        sub="Meow!"
        accent="#f472b6"
        position={[0, 0.56, 0]}
        visible={chirping}
      />
    </group>
  );
}

function LabDog({
  theme = 'dark',
  onPetClick,
}: {
  theme?: ThemeMode;
  onPetClick?: () => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const legRefs = useRef<(THREE.Mesh | null)[]>([]);
  const [barking, setBarking] = useState(false);
  const barkRef = useRef(false);
  barkRef.current = barking;

  // Obstacle-free patrol loop strictly inside central aisle & open front hall
  const waypoints = useMemo(
    () => [
      new THREE.Vector3(0.75, 0, 7.0),
      new THREE.Vector3(-0.75, 0, 7.0),
      new THREE.Vector3(-0.85, 0, 2.0),
      new THREE.Vector3(-0.75, 0, -2.9),
      new THREE.Vector3(1.1, 0, -3.25),
      new THREE.Vector3(5.8, 0, -3.5),
      new THREE.Vector3(6.4, 0, -4.3),
      new THREE.Vector3(5.2, 0, -3.3),
      new THREE.Vector3(0.95, 0, -3.1),
      new THREE.Vector3(0.95, 0, 3.8),
    ],
    []
  );

  const dogCurve = useMemo(
    () => new THREE.CatmullRomCurve3(waypoints, true, 'catmullrom', 0.45),
    [waypoints]
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const speedMul = theme === 'light' ? 1.0 : 0.72;
    const { pos, angle } = sampleClosedLoop(
      dogCurve,
      t * 0.028 * speedMul + 0.35,
      _dogPos,
      _dogTan
    );

    const hop = barkRef.current ? Math.abs(Math.sin(t * 16)) * 0.18 : 0;

    if (groupRef.current) {
      groupRef.current.position.set(pos.x, hop, pos.z);
      groupRef.current.rotation.y = angle;
    }

    if (tailRef.current) {
      tailRef.current.rotation.z = Math.sin(t * 13) * 0.48;
    }

    if (headRef.current) {
      headRef.current.rotation.x = Math.sin(t * 5) * 0.05;
    }

    legRefs.current.forEach((leg, idx) => {
      if (!leg) return;
      const phase = idx === 0 || idx === 3 ? 0 : Math.PI;
      leg.rotation.x = Math.sin(t * 11 + phase) * 0.5;
    });
  });

  return (
    <group
      ref={groupRef}
      onClick={(e) => {
        e.stopPropagation();
        setBarking(true);
        onPetClick?.();
        window.setTimeout(() => setBarking(false), 2000);
      }}
    >
      {/* Body (Corgi/Shiba Golden Tan) */}
      <RoundedBox args={[0.25, 0.21, 0.44]} radius={0.08} position={[0, 0.23, 0]} castShadow>
        <meshStandardMaterial color="#d97706" roughness={0.7} />
      </RoundedBox>
      {/* White Chest Ruff */}
      <RoundedBox args={[0.21, 0.16, 0.16]} radius={0.06} position={[0, 0.22, 0.17]}>
        <meshStandardMaterial color="#f8fafc" roughness={0.75} />
      </RoundedBox>
      {/* Indigo Collar */}
      <mesh position={[0, 0.28, 0.19]} rotation={[0.35, 0, 0]}>
        <torusGeometry args={[0.095, 0.016, 8, 16]} />
        <meshStandardMaterial color="#818cf8" emissive="#6366f1" emissiveIntensity={0.6} />
      </mesh>

      {/* Head & Snout */}
      <group ref={headRef} position={[0, 0.36, 0.23]}>
        <RoundedBox args={[0.22, 0.19, 0.2]} radius={0.07} castShadow>
          <meshStandardMaterial color="#eab308" roughness={0.68} />
        </RoundedBox>
        {/* Snout */}
        <RoundedBox args={[0.11, 0.085, 0.11]} radius={0.035} position={[0, -0.035, 0.11]}>
          <meshStandardMaterial color="#fef3c7" roughness={0.7} />
        </RoundedBox>
        {/* Nose */}
        <mesh position={[0, -0.015, 0.165]}>
          <sphereGeometry args={[0.02, 8, 8]} />
          <meshStandardMaterial color="#0f172a" roughness={0.3} />
        </mesh>
        {/* Perky Ears */}
        {[-0.075, 0.075].map((ex, i) => (
          <mesh key={i} position={[ex, 0.12, -0.01]} rotation={[0, 0, i === 0 ? 0.18 : -0.18]} castShadow>
            <coneGeometry args={[0.048, 0.1, 4]} />
            <meshStandardMaterial color="#b45309" roughness={0.75} />
          </mesh>
        ))}
        {/* Eyes */}
        {[-0.052, 0.052].map((ex, i) => (
          <mesh key={i} position={[ex, 0.025, 0.102]}>
            <sphereGeometry args={[0.017, 8, 8]} />
            <meshStandardMaterial color="#0f172a" roughness={0.2} />
          </mesh>
        ))}
      </group>

      {/* Wagging Fluffy Tail */}
      <group ref={tailRef} position={[0, 0.29, -0.22]}>
        <RoundedBox args={[0.06, 0.17, 0.06]} radius={0.025} position={[0, 0.07, -0.03]} rotation={[-0.45, 0, 0]} castShadow>
          <meshStandardMaterial color="#fef3c7" roughness={0.7} />
        </RoundedBox>
      </group>

      {/* 4 Articulated Legs */}
      {[
        [-0.08, 0.11, 0.14],
        [0.08, 0.11, 0.14],
        [-0.08, 0.11, -0.14],
        [0.08, 0.11, -0.14],
      ].map(([lx, ly, lz], idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            legRefs.current[idx] = el;
          }}
          position={[lx, ly, lz]}
          castShadow
        >
          <capsuleGeometry args={[0.03, 0.1, 4, 8]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.75} />
        </mesh>
      ))}

      <BubbleSprite
        title=""
        sub="Woof!"
        accent="#38bdf8"
        position={[0, 0.62, 0]}
        visible={barking}
      />
    </group>
  );
}

export const LabPets = memo(function LabPets({
  theme = 'dark',
  onInteractPet,
}: {
  theme?: ThemeMode;
  onInteractPet?: (pet: 'cat' | 'dog') => void;
}) {
  return (
    <group>
      <LabCat theme={theme} onPetClick={() => onInteractPet?.('cat')} />
      <LabDog theme={theme} onPetClick={() => onInteractPet?.('dog')} />
    </group>
  );
});
