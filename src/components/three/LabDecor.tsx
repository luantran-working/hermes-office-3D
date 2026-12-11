import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { AgentNode, SystemStats, ThemeMode } from '../../types/hermes';
import type { Language } from '../../utils/i18n';
import { drawTokenWallTV } from '../../utils/screenTextures';
import { sharedMaterial } from './sharedThree';

// ---------------------------------------------------------------------------
// Module-scope shared assets (t_b873ad95): one geometry + one material for
// ALL fish (single instanced draw call), one for bubbles. Never disposed.
// ---------------------------------------------------------------------------
const FISH_COUNT = 9;
const BUBBLE_COUNT = 10;

let fishGeo: THREE.BufferGeometry | null = null;
let fishMat: THREE.MeshStandardMaterial | null = null;
let bubbleGeo: THREE.BufferGeometry | null = null;
let bubbleMat: THREE.MeshStandardMaterial | null = null;

function getFishAssets() {
  if (!fishGeo) {
    // Elongated octahedron reads as a stylized fish body at tiny scale
    fishGeo = new THREE.OctahedronGeometry(0.055);
    fishGeo.scale(1.7, 0.7, 0.55);
  }
  if (!fishMat) {
    fishMat = new THREE.MeshStandardMaterial({
      roughness: 0.35,
      metalness: 0.25,
      emissive: '#0ea5e9',
      emissiveIntensity: 0.35,
    });
  }
  if (!bubbleGeo) bubbleGeo = new THREE.SphereGeometry(0.016, 6, 6);
  if (!bubbleMat) {
    bubbleMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.65,
      roughness: 0.1,
      metalness: 0.1,
    });
  }
  return { fishGeo, fishMat, bubbleGeo, bubbleMat };
}

const FISH_PALETTE = ['#fb923c', '#38bdf8', '#f472b6', '#facc15', '#34d399', '#f87171'];

interface FishParam {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
}

/**
 * Desktop fish tank: cabinet + glass + water + sand, ONE instancedMesh for
 * all fish and ONE for rising bubbles. A single useFrame updates both
 * instance buffers (cheap: 19 matrix composes at 60Hz demand-loop).
 */
export const FishTank = memo(function FishTank({
  theme,
  position = [7.9, 0, 8.8],
  rotationY = -0.5,
}: {
  theme: ThemeMode;
  position?: [number, number, number];
  rotationY?: number;
}) {
  const isDark = theme === 'dark';
  const fishRef = useRef<THREE.InstancedMesh>(null);
  const bubbleRef = useRef<THREE.InstancedMesh>(null);
  const stripRef = useRef<THREE.MeshStandardMaterial>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const assets = useMemo(() => getFishAssets(), []);
  const params = useMemo<FishParam[]>(
    () =>
      Array.from({ length: FISH_COUNT }, (_, i) => ({
        cx: ((i * 37) % 10) / 10 - 0.5,
        cy: 0.62 + ((i * 53) % 10) / 10 * 0.35,
        cz: ((i * 71) % 10) / 10 - 0.5,
        rx: 0.32 + ((i * 29) % 5) / 5 * 0.28,
        rz: 0.14 + ((i * 41) % 5) / 5 * 0.12,
        speed: (i % 2 === 0 ? 1 : -1) * (0.35 + ((i * 17) % 5) / 5 * 0.3),
        phase: (i / FISH_COUNT) * Math.PI * 2,
      })),
    []
  );

  // Per-instance colors set once
  useEffect(() => {
    const mesh = fishRef.current;
    if (!mesh) return;
    const c = new THREE.Color();
    for (let i = 0; i < FISH_COUNT; i++) {
      mesh.setColorAt(i, c.set(FISH_PALETTE[i % FISH_PALETTE.length]));
    }
    mesh.instanceColor!.needsUpdate = true;
  }, []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const fish = fishRef.current;
    if (fish) {
      for (let i = 0; i < FISH_COUNT; i++) {
        const p = params[i];
        const a = p.phase + t * p.speed;
        const x = p.cx + Math.cos(a) * p.rx;
        const z = p.cz + Math.sin(a) * p.rz * 2;
        const y = p.cy + Math.sin(t * 1.7 + p.phase * 3) * 0.05;
        dummy.position.set(x, y, z);
        // Heading from velocity direction
        const vx = -Math.sin(a) * p.rx * p.speed;
        const vz = Math.cos(a) * p.rz * 2 * p.speed;
        dummy.rotation.set(0, Math.atan2(vx, vz), 0);
        dummy.updateMatrix();
        fish.setMatrixAt(i, dummy.matrix);
      }
      fish.instanceMatrix.needsUpdate = true;
    }
    const bubbles = bubbleRef.current;
    if (bubbles) {
      for (let i = 0; i < BUBBLE_COUNT; i++) {
        const lane = (i % 3) - 1;
        const rise = ((t * 0.35 + i * 0.13) % 1) * 0.55;
        dummy.position.set(lane * 0.22 + Math.sin(t * 2 + i) * 0.02, 0.42 + rise, 0.1);
        const s = 0.6 + rise;
        dummy.scale.setScalar(s);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        bubbles.setMatrixAt(i, dummy.matrix);
      }
      dummy.scale.setScalar(1);
      bubbles.instanceMatrix.needsUpdate = true;
    }
    if (stripRef.current) {
      stripRef.current.emissiveIntensity = (isDark ? 1.6 : 0.7) + Math.sin(t * 2.2) * 0.25;
    }
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Cabinet stand */}
      <RoundedBox args={[1.5, 0.62, 0.7]} radius={0.03} position={[0, 0.31, 0]} castShadow receiveShadow>
        <primitive object={sharedMaterial({ color: isDark ? '#1e293b' : '#475569', roughness: 0.5, metalness: 0.25 })} attach="material" />
      </RoundedBox>
      {/* Glass shell */}
      <mesh position={[0, 0.95, 0]}>
        <boxGeometry args={[1.44, 0.66, 0.64]} />
        <primitive object={sharedMaterial({ color: '#bae6fd', roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.18 })} attach="material" />
      </mesh>
      {/* Water volume */}
      <mesh position={[0, 0.93, 0]}>
        <boxGeometry args={[1.38, 0.56, 0.58]} />
        <primitive object={sharedMaterial({ color: isDark ? '#0369a1' : '#7dd3fc', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.45 })} attach="material" />
      </mesh>
      {/* Sand bed */}
      <mesh position={[0, 0.68, 0]} receiveShadow>
        <boxGeometry args={[1.38, 0.05, 0.58]} />
        <primitive object={sharedMaterial({ color: '#d6b48a', roughness: 0.9 })} attach="material" />
      </mesh>
      {/* Light strip */}
      <mesh position={[0, 1.3, 0]}>
        <boxGeometry args={[1.44, 0.03, 0.1]} />
        <meshStandardMaterial
          ref={stripRef}
          color="#e0f2fe"
          emissive="#38bdf8"
          emissiveIntensity={1.6}
        />
      </mesh>
      {/* Hood */}
      <mesh position={[0, 1.33, 0]}>
        <boxGeometry args={[1.48, 0.05, 0.68]} />
        <primitive object={sharedMaterial({ color: isDark ? '#0f172a' : '#334155', roughness: 0.4, metalness: 0.5 })} attach="material" />
      </mesh>
      {/* Instanced fish — 1 draw call */}
      <instancedMesh
        ref={fishRef}
        args={[assets.fishGeo, assets.fishMat, FISH_COUNT]}
        frustumCulled={false}
      />
      {/* Rising bubbles — 1 draw call */}
      <instancedMesh
        ref={bubbleRef}
        args={[assets.bubbleGeo, assets.bubbleMat, BUBBLE_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
});

/**
 * Wall-mounted TV showing the live token chart from the snapshot.
 * Canvas redraws data-driven (snapshot change + 2s LIVE pulse) — no
 * per-frame repaint, 2 draw calls (frame + screen).
 */
export const TokenWallTV = memo(function TokenWallTV({
  stats,
  agents,
  lang,
  position = [0.2, 2.45, -7.02],
}: {
  stats: SystemStats;
  agents: AgentNode[];
  lang: Language;
  position?: [number, number, number];
}) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 288;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { canvas: c, texture: t };
  }, []);

  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setPulse((p) => p + 1), 2000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawTokenWallTV(ctx, canvas.width, canvas.height, stats, agents, pulse, lang);
      texture.needsUpdate = true;
    }
  }, [canvas, texture, stats, agents, pulse, lang]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={position}>
      {/* Wall mount arm */}
      <mesh position={[0, 0.1, -0.1]}>
        <boxGeometry args={[0.18, 0.18, 0.22]} />
        <primitive object={sharedMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.7 })} attach="material" />
      </mesh>
      {/* TV frame */}
      <RoundedBox args={[3.5, 2.0, 0.1]} radius={0.04} castShadow>
        <primitive object={sharedMaterial({ color: '#0f172a', roughness: 0.3, metalness: 0.7 })} attach="material" />
      </RoundedBox>
      {/* Screen */}
      <mesh position={[0, 0, 0.056]}>
        <planeGeometry args={[3.32, 1.86]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      {/* Power LED */}
      <mesh position={[1.55, -1.04, 0.056]}>
        <circleGeometry args={[0.025, 12]} />
        <meshBasicMaterial color="#a78bfa" toneMapped={false} />
      </mesh>
    </group>
  );
});
