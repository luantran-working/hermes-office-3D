/* eslint-disable react-hooks/purity -- Particle velocities and colours are
   randomised once per burst and only ever read inside useFrame; they never
   reach render output, so the idempotency rule is a false positive here. */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GATEWAY_CORE_POS } from '../../utils/labLayout';

export interface CelebrationTrigger {
  key: number;
  kind: 'task' | 'cron';
}

interface CelebrationFxProps {
  trigger: CelebrationTrigger | null;
  quality?: 'high' | 'balanced' | 'lite';
}

const CONFETTI_COLORS = ['#38bdf8', '#818cf8', '#f59e0b', '#10b981', '#f472b6', '#fde68a', '#ffffff'];
const DURATION = 3.6;

function useDemandInvalidate(active: boolean) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => invalidate(), 1000 / 60);
    return () => window.clearInterval(id);
  }, [active, invalidate]);
}

const CelebrationBurst = memo(function CelebrationBurst({
  trigger,
  quality = 'high',
}: {
  trigger: CelebrationTrigger;
  quality: 'high' | 'balanced' | 'lite';
}) {
  const origin = useMemo(
    () => new THREE.Vector3(GATEWAY_CORE_POS[0], 1.9, GATEWAY_CORE_POS[2]),
    []
  );
  const startRef = useRef(performance.now() / 1000);
  useEffect(() => {
    startRef.current = performance.now() / 1000;
  }, [trigger.key]);

  const confettiCount = quality === 'lite' ? 70 : quality === 'balanced' ? 140 : 220;
  const rayCount = quality === 'lite' ? 48 : quality === 'balanced' ? 80 : 120;

  const flashRef = useRef<THREE.PointLight>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const confettiRef = useRef<THREE.InstancedMesh>(null);
  const raysRef = useRef<THREE.Points>(null);

  // Per-particle sim state (allocated once per trigger)
  const sim = useMemo(() => {
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const confetti = Array.from({ length: confettiCount }, () => {
      const ang = rand(0, Math.PI * 2);
      const speed = rand(1.6, 4.6);
      return {
        dir: new THREE.Vector3(Math.cos(ang) * rand(0.3, 1), rand(0.7, 1.6), Math.sin(ang) * rand(0.3, 1)).normalize(),
        speed,
        spin: rand(2, 9) * (Math.random() > 0.5 ? 1 : -1),
        phase: rand(0, Math.PI * 2),
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      };
    });
    const rays = Array.from({ length: rayCount }, () => {
      const ang = rand(0, Math.PI * 2);
      const elev = rand(-0.35, 1.1);
      return {
        dir: new THREE.Vector3(
          Math.cos(ang) * Math.cos(elev),
          Math.sin(elev),
          Math.sin(ang) * Math.cos(elev)
        ),
        speed: rand(3.2, 6.5),
      };
    });
    return { confetti, rays };
  }, [trigger.key, confettiCount, rayCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const rayGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rayCount * 3), 3));
    return g;
  }, [rayCount]);

  const confettiColor = useMemo(() => {
    const c = new THREE.Color();
    return { get: (i: number) => c.set(sim.confetti[i % sim.confetti.length].color) };
  }, [sim]);

  useEffect(() => {
    // Paint instance colors once
    const mesh = confettiRef.current;
    if (mesh) {
      for (let i = 0; i < confettiCount; i++) mesh.setColorAt(i, confettiColor.get(i));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return () => {
      rayGeo.dispose();
    };
  }, [confettiCount, confettiColor, rayGeo]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(() => {
    // Wall-clock elapsed since mount (independent of R3F clock pauses)
    const elapsed = performance.now() / 1000 - startRef.current;
    const k = Math.min(1, elapsed / DURATION);
    const fade = 1 - k * k;

    if (flashRef.current) {
      // Core flash: peak instantly, decay over ~3s
      flashRef.current.intensity = 28 * Math.exp(-elapsed * 1.6) + 2 * fade;
    }
    if (ringRef.current) {
      const r = 0.4 + elapsed * 3.4;
      ringRef.current.scale.setScalar(Math.min(r, 12));
      const mat = ringRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.75 * fade;
    }
    // Confetti: ballistic rise then flutter-fall
    const mesh = confettiRef.current;
    if (mesh) {
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(1, fade * 1.6);
      for (let i = 0; i < confettiCount; i++) {
        const p = sim.confetti[i];
        const tt = elapsed;
        const rise = p.speed * tt - 2.6 * tt * tt;
        dummy.position.set(
          origin.x + p.dir.x * p.speed * tt * 0.9 + Math.sin(tt * 3 + p.phase) * 0.35 * tt,
          origin.y + rise * 0.85,
          origin.z + p.dir.z * p.speed * tt * 0.9 + Math.cos(tt * 2.4 + p.phase) * 0.3 * tt
        );
        if (dummy.position.y < 0.06) dummy.position.y = 0.06;
        dummy.rotation.set(tt * p.spin, p.phase + tt * p.spin * 0.7, tt * p.spin * 0.5);
        const s = Math.max(0.001, 1 - k * k * 0.7);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    // Rays: fast radial streaks fading in first ~1.2s
    if (raysRef.current) {
      const pos = rayGeo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const rayFade = Math.max(0, 1 - elapsed / 1.4);
      for (let i = 0; i < rayCount; i++) {
        const r = sim.rays[i];
        const d = r.speed * elapsed;
        arr[i * 3] = origin.x + r.dir.x * d;
        arr[i * 3 + 1] = origin.y + r.dir.y * d;
        arr[i * 3 + 2] = origin.z + r.dir.z * d;
      }
      pos.needsUpdate = true;
      const mat = raysRef.current.material as THREE.PointsMaterial;
      mat.opacity = 0.9 * rayFade;
    }
  });

  return (
    <group>
      {/* Core flash light — decays over ~3s */}
      <pointLight
        ref={flashRef}
        position={[origin.x, origin.y + 0.4, origin.z]}
        color="#fde68a"
        intensity={28}
        distance={16}
      />
      {/* Expanding shockwave ring */}
      <mesh ref={ringRef} position={[origin.x, 0.12, origin.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.85, 1.0, 48]} />
        <meshBasicMaterial color="#fde68a" transparent opacity={0.75} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {/* Mini fireworks: additive point streaks */}
      <points ref={raysRef} geometry={rayGeo}>
        <pointsMaterial
          color="#fef3c7"
          size={0.14}
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          sizeAttenuation
        />
      </points>
      {/* Confetti rain (instanced planes, one draw call) */}
      <instancedMesh ref={confettiRef} args={[undefined, undefined, confettiCount]} frustumCulled={false}>
        <planeGeometry args={[0.11, 0.07]} />
        <meshBasicMaterial transparent opacity={1} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
      </instancedMesh>
    </group>
  );
});

/**
 * Celebration FX: core burst beam + confetti/fireworks rain + core light
 * shift (~3-4s), then self-unmounts. Instanced/points only, no new
 * textures, honors the `frameloop=\"demand\"` scene by invalidating while live.
 */
export const CelebrationFx = memo(function CelebrationFx({ trigger, quality = 'high' }: CelebrationFxProps) {
  const [live, setLive] = useState<CelebrationTrigger | null>(trigger);
  useDemandInvalidate(live !== null);

  useEffect(() => {
    if (!trigger) return;
    setLive(trigger);
    const id = window.setTimeout(() => setLive(null), DURATION * 1000 + 300);
    return () => window.clearTimeout(id);
  }, [trigger]);

  if (!live) return null;
  return <CelebrationBurst key={live.key} trigger={live} quality={quality} />;
});
