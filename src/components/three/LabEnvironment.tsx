import { memo, MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { SceneText } from './SceneText';
import { FishTank, TokenWallTV } from './LabDecor';
import * as THREE from 'three';
import {
  AgentNode,
  CronJobInfo,
  GatewayStatus,
  HostMetrics,
  KanbanTask,
  SystemStats,
  ThemeMode,
} from '../../types/hermes';
import { CRON_STATION_POS, GATEWAY_CORE_POS } from '../../utils/labLayout';
import { Language } from '../../utils/i18n';
import {
  drawCronStationBoard,
  drawKanbanBoard,
  drawTelemetryBoard,
} from '../../utils/screenTextures';

interface LabEnvironmentProps {
  gateway: GatewayStatus;
  hostMetrics?: HostMetrics;
  activeCount: number;
  agents: AgentNode[];
  kanbanTasks: KanbanTask[];
  cronJobs: CronJobInfo[];
  stats: SystemStats;
  theme: ThemeMode;
  lang: Language;
  showDrone: boolean;
  showDecor: boolean;
  restroomOccupiedRef?: MutableRefObject<boolean>;
  onFocusTelemetry: () => void;
  onFocusCron: () => void;
  onFocusKanban?: () => void;
  onFocusCore?: () => void;
  onInteractBookshelf?: () => void;
  onInteractStation?: (station: 'coffee' | 'restroom' | 'core') => void;
}

function LabPlant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.26, 0.2, 0.5, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.25} />
      </mesh>
      <mesh position={[0, 0.49, 0]}>
        <cylinderGeometry args={[0.23, 0.23, 0.04, 16]} />
        <meshStandardMaterial color="#1e293b" roughness={0.9} />
      </mesh>
      {[
        [0, 0.72, 0, 0.24],
        [-0.14, 0.64, 0.1, 0.16],
        [0.14, 0.66, -0.08, 0.17],
        [0.05, 0.88, 0.06, 0.14],
        [-0.08, 0.82, -0.1, 0.13],
      ].map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]} castShadow>
          <dodecahedronGeometry args={[r, 1]} />
          <meshStandardMaterial
            color={i % 2 === 0 ? '#10b981' : '#059669'}
            roughness={0.65}
          />
        </mesh>
      ))}
    </group>
  );
}

function ServerRack({
  position,
  active,
  theme,
}: {
  position: [number, number, number];
  active: boolean;
  theme: ThemeMode;
}) {
  const ledRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    ledRefs.current.forEach((mat, idx) => {
      if (!mat) return;
      const pulse = 0.65 + 0.55 * Math.sin(t * (3.4 + idx * 1.1) + position[0]);
      mat.emissiveIntensity = active ? pulse * 1.45 : 0.2;
    });
  });

  return (
    <group position={position}>
      <RoundedBox args={[0.92, 2.38, 0.82]} radius={0.045} position={[0, 1.19, 0]} castShadow receiveShadow>
        <meshStandardMaterial
          color={theme === 'dark' ? '#0f172a' : '#334155'}
          metalness={0.65}
          roughness={0.32}
        />
      </RoundedBox>
      {/* Top Status Trim */}
      <mesh position={[0, 2.39, 0.32]}>
        <boxGeometry args={[0.72, 0.03, 0.06]} />
        <meshStandardMaterial
          color={active ? '#38bdf8' : '#475569'}
          emissive={active ? '#0ea5e9' : '#1e293b'}
          emissiveIntensity={active ? 1.2 : 0.2}
        />
      </mesh>
      <mesh position={[0, 1.19, 0.415]}>
        <boxGeometry args={[0.78, 2.12, 0.02]} />
        <meshStandardMaterial
          color="#020617"
          transparent
          opacity={0.72}
          metalness={0.85}
          roughness={0.12}
        />
      </mesh>
      {[-0.72, -0.36, 0, 0.36, 0.72].map((yOffset, idx) => (
        <group key={idx} position={[0, 1.18 + yOffset, 0.37]}>
          <mesh>
            <boxGeometry args={[0.68, 0.18, 0.05]} />
            <meshStandardMaterial color="#1e293b" metalness={0.55} roughness={0.38} />
          </mesh>
          <mesh position={[-0.2, 0, 0.03]}>
            <boxGeometry args={[0.16, 0.032, 0.02]} />
            <meshStandardMaterial
              ref={(el) => {
                ledRefs.current[idx] = el;
              }}
              color={idx % 2 === 0 ? '#38bdf8' : '#818cf8'}
              emissive={active ? (idx % 2 === 0 ? '#0ea5e9' : '#6366f1') : '#1e293b'}
              emissiveIntensity={active ? 1.2 : 0.2}
            />
          </mesh>
          {/* Blade Drive Micro LEDs */}
          {[0.08, 0.17, 0.25].map((bx, bi) => (
            <mesh key={bi} position={[bx, 0, 0.03]}>
              <boxGeometry args={[0.04, 0.04, 0.015]} />
              <meshStandardMaterial
                color={active ? '#10b981' : '#334155'}
                emissive={active ? '#10b981' : '#1e293b'}
                emissiveIntensity={active ? 0.9 : 0.1}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function PatrolDrone() {
  const droneRef = useRef<THREE.Group>(null);
  const rotorRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (droneRef.current) {
      droneRef.current.position.x = Math.sin(t * 0.45) * 1.15;
      droneRef.current.position.z = 1.6 + Math.sin(t * 0.225) * 4.5;
      droneRef.current.position.y = 2.45 + Math.sin(t * 2.2) * 0.1;
      droneRef.current.rotation.y = Math.cos(t * 0.45) * 0.45;
      droneRef.current.rotation.z = -Math.cos(t * 0.45) * 0.08;
    }
    rotorRefs.current.forEach((r) => {
      if (r) r.rotation.y = t * 28;
    });
  });

  return (
    <group ref={droneRef} position={[0, 2.45, 1.6]}>
      <RoundedBox args={[0.34, 0.12, 0.42]} radius={0.05} castShadow>
        <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.25} />
      </RoundedBox>
      <mesh position={[0, 0, -0.22]}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={2.0} />
      </mesh>
      {[
        [-0.24, 0.06, -0.22],
        [0.24, 0.06, -0.22],
        [-0.24, 0.06, 0.22],
        [0.24, 0.06, 0.22],
      ].map(([rx, ry, rz], idx) => (
        <group key={idx} position={[rx, ry, rz]}>
          <mesh
            ref={(el) => {
              rotorRefs.current[idx] = el;
            }}
          >
            <boxGeometry args={[0.22, 0.012, 0.03]} />
            <meshStandardMaterial color="#7dd3fc" emissive="#38bdf8" emissiveIntensity={0.6} />
          </mesh>
        </group>
      ))}
      <pointLight position={[0, -0.2, 0]} color="#38bdf8" intensity={1.2} distance={4.5} />
    </group>
  );
}

const OCCUPIED_HEX = '#f59e0b';
const FREE_HEX = '#10b981';

function TelemetryWallboard({
  stats,
  hostMetrics,
  agents,
  theme,
  lang,
  onClick,
}: {
  stats: SystemStats;
  hostMetrics?: HostMetrics;
  agents: AgentNode[];
  theme: ThemeMode;
  lang: Language;
  onClick: () => void;
}) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { canvas: c, texture: t };
  }, []);

  const tickRef = useRef(0);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  if (!ctxRef.current) ctxRef.current = canvas.getContext('2d');

  useEffect(() => {
    // Data-driven redraw (single path) — no duplicate useFrame repaint
    const ctx = ctxRef.current;
    if (ctx) {
      tickRef.current += 1;
      drawTelemetryBoard(ctx, canvas.width, canvas.height, stats, agents, tickRef.current, theme, lang, hostMetrics);
      texture.needsUpdate = true;
    }
  }, [canvas, texture, stats, agents, theme, lang, hostMetrics]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group
      position={[5.15, 2.05, -6.98]}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <RoundedBox args={[5.35, 2.65, 0.12]} radius={0.05} castShadow>
        <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.3} />
      </RoundedBox>
      <mesh position={[0, 0, 0.068]}>
        <planeGeometry args={[5.12, 2.44]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}

function KanbanWallboard({
  kanbanTasks,
  theme,
  lang,
  onClick,
}: {
  kanbanTasks: KanbanTask[];
  theme: ThemeMode;
  lang: Language;
  onClick?: () => void;
}) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 320;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { canvas: c, texture: t };
  }, []);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawKanbanBoard(ctx, canvas.width, canvas.height, kanbanTasks, lang);
      texture.needsUpdate = true;
    }
  }, [canvas, texture, kanbanTasks, lang]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group
      position={[-9.42, 1.95, -1.6]}
      rotation={[0, Math.PI / 2, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      <RoundedBox args={[3.5, 1.75, 0.09]} radius={0.04}>
        <meshStandardMaterial
          color={theme === 'dark' ? '#0f172a' : '#334155'}
          metalness={0.5}
          roughness={0.35}
        />
      </RoundedBox>
      <mesh position={[0, 0, 0.05]}>
        <planeGeometry args={[3.28, 1.56]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}

function CronDispatchStation({
  cronJobs,
  theme,
  lang,
  onClick,
}: {
  cronJobs: CronJobInfo[];
  theme: ThemeMode;
  lang: Language;
  onClick: () => void;
}) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { canvas: c, texture: t };
  }, []);

  const tickRef = useRef(0);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  if (!ctxRef.current) ctxRef.current = canvas.getContext('2d');

  useEffect(() => {
    // Single 1Hz path: data-driven redraw only, no duplicate per-frame repaint
    const ctx = ctxRef.current;
    if (ctx) {
      tickRef.current += 1;
      drawCronStationBoard(ctx, canvas.width, canvas.height, cronJobs, tickRef.current, lang);
      texture.needsUpdate = true;
    }
  }, [canvas, texture, cronJobs, lang]);

  useEffect(() => () => texture.dispose(), [texture]);

  const activeJobs = cronJobs.filter((j) => j.enabled).length;

  return (
    <group
      position={CRON_STATION_POS}
      rotation={[0, -Math.PI / 2, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <RoundedBox args={[2.3, 1.0, 0.65]} radius={0.04} position={[0, 0.5, 0]} castShadow receiveShadow>
        <meshStandardMaterial
          color={theme === 'dark' ? '#0f172a' : '#334155'}
          metalness={0.5}
          roughness={0.35}
        />
      </RoundedBox>
      <RoundedBox args={[2.35, 1.42, 0.1]} radius={0.04} position={[0, 1.75, 0]} castShadow>
        <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.3} />
      </RoundedBox>
      <mesh position={[0, 1.75, 0.056]}>
        <planeGeometry args={[2.18, 1.28]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0.95, 2.55, 0]}>
        <sphereGeometry args={[0.07, 14, 14]} />
        <meshStandardMaterial
          color={activeJobs > 0 ? '#10b981' : '#64748b'}
          emissive={activeJobs > 0 ? '#10b981' : '#334155'}
          emissiveIntensity={activeJobs > 0 ? 1.8 : 0.3}
        />
      </mesh>
    </group>
  );
}

/**
 * Upgraded Multi-Tier Sci-Fi Quantum Gateway Core:
 * Radial coolant conduits, 4 containment pylons, triple-layered crystal nucleus,
 * 3 orthogonal gimbal gyro rings, orbiting data satellites, and overhead halo crown.
 */
function GatewayCore({
  gateway,
  activeCount,
  theme,
  onClick,
}: {
  gateway: GatewayStatus;
  activeCount: number;
  theme: ThemeMode;
  onClick?: () => void;
}) {
  const nucleusRef = useRef<THREE.Mesh>(null);
  const crystalRef = useRef<THREE.Mesh>(null);
  const cageRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Group>(null);
  const ring2Ref = useRef<THREE.Group>(null);
  const ring3Ref = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Group>(null);
  const satellitesRef = useRef<THREE.Group>(null);
  const beamRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const speed = gateway.running ? 0.7 + activeCount * 0.28 : 0.14;
    const hoverY = 1.68 + Math.sin(t * 2.1) * 0.06;

    if (nucleusRef.current) {
      const s = 1 + Math.sin(t * (gateway.running ? 4.2 : 1.5)) * 0.08;
      nucleusRef.current.position.y = hoverY;
      nucleusRef.current.scale.setScalar(s);
    }
    if (crystalRef.current) {
      crystalRef.current.position.y = hoverY;
      crystalRef.current.rotation.y = -t * speed * 0.9;
      crystalRef.current.rotation.x = Math.sin(t * 0.6) * 0.3;
    }
    if (cageRef.current) {
      cageRef.current.position.y = hoverY;
      cageRef.current.rotation.y = t * speed * 1.15;
      cageRef.current.rotation.z = Math.cos(t * 0.5) * 0.25;
    }
    if (ring1Ref.current) {
      ring1Ref.current.position.y = hoverY;
      ring1Ref.current.rotation.z = t * speed * 1.1;
      ring1Ref.current.rotation.x = Math.PI / 3 + Math.sin(t * 0.35) * 0.12;
    }
    if (ring2Ref.current) {
      ring2Ref.current.position.y = hoverY;
      ring2Ref.current.rotation.z = -t * speed * 0.85;
      ring2Ref.current.rotation.y = Math.PI / 4;
      ring2Ref.current.rotation.x = -Math.PI / 5;
    }
    if (ring3Ref.current) {
      ring3Ref.current.position.y = hoverY;
      ring3Ref.current.rotation.y = t * speed * 0.65;
      ring3Ref.current.rotation.x = Math.PI / 2 + Math.cos(t * 0.4) * 0.16;
    }
    if (satellitesRef.current) {
      satellitesRef.current.position.y = hoverY;
      satellitesRef.current.rotation.y = -t * speed * 1.35;
    }
    if (haloRef.current) {
      haloRef.current.rotation.y = t * speed * 0.45;
    }
    if (beamRef.current) {
      const pulseScale = 0.92 + Math.sin(t * 5.0) * 0.08;
      beamRef.current.scale.set(pulseScale, 1, pulseScale);
    }
  });

  const primary = gateway.running ? '#38bdf8' : '#64748b';
  const secondary = gateway.running ? '#818cf8' : '#475569';
  const tertiary = gateway.running ? '#22d3ee' : '#475569';
  const darkMetal = theme === 'dark' ? '#0f172a' : '#334155';

  return (
    <group
      position={GATEWAY_CORE_POS}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      {/* Tier 1: Wide Octagonal Base Dais */}
      <mesh position={[0, 0.08, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[1.52, 1.66, 0.16, 8]} />
        <meshStandardMaterial color={darkMetal} metalness={0.78} roughness={0.26} />
      </mesh>
      {/* Glowing Containment Floor Ring */}
      <mesh position={[0, 0.165, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.28, 1.44, 48]} />
        <meshStandardMaterial
          color={primary}
          emissive={primary}
          emissiveIntensity={gateway.running ? 1.55 : 0.25}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 8 Radial Illuminated Coolant Conduits */}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const angle = (i * Math.PI) / 4;
        return (
          <group key={i} rotation={[0, angle, 0]}>
            <mesh position={[0, 0.17, 1.0]}>
              <boxGeometry args={[0.075, 0.025, 0.7]} />
              <meshStandardMaterial
                color={i % 2 === 0 ? primary : secondary}
                emissive={i % 2 === 0 ? primary : secondary}
                emissiveIntensity={gateway.running ? 1.15 : 0.2}
              />
            </mesh>
          </group>
        );
      })}

      {/* Tier 2: Precision Emitter Pedestal */}
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.88, 0.54, 16]} />
        <meshStandardMaterial color="#1e293b" metalness={0.72} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.71, 0]}>
        <torusGeometry args={[0.56, 0.032, 10, 32]} />
        <meshStandardMaterial
          color={tertiary}
          emissive={tertiary}
          emissiveIntensity={gateway.running ? 1.6 : 0.2}
        />
      </mesh>

      {/* 4 Diagonal Plasma Containment Pylons pointing toward Core Nucleus */}
      {[Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4].map((ang, i) => (
        <group key={i} rotation={[0, ang, 0]}>
          <group position={[0, 0.56, 1.16]} rotation={[-0.36, 0, 0]}>
            <RoundedBox args={[0.14, 0.96, 0.16]} radius={0.025} castShadow>
              <meshStandardMaterial color={darkMetal} metalness={0.75} roughness={0.25} />
            </RoundedBox>
            {/* Glowing Injector Strip along inner pylon face */}
            <mesh position={[0, 0.08, -0.082]}>
              <boxGeometry args={[0.045, 0.68, 0.02]} />
              <meshStandardMaterial
                color={secondary}
                emissive={secondary}
                emissiveIntensity={gateway.running ? 1.45 : 0.2}
              />
            </mesh>
            {/* Tip Emitter Nozzle */}
            <mesh position={[0, 0.52, 0]}>
              <sphereGeometry args={[0.055, 10, 10]} />
              <meshStandardMaterial
                color={primary}
                emissive={primary}
                emissiveIntensity={gateway.running ? 2.1 : 0.3}
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Vertical Holographic Energy Column */}
      <mesh ref={beamRef} position={[0, 1.75, 0]}>
        <cylinderGeometry args={[0.14, 0.24, 2.05, 16, 1, true]} />
        <meshStandardMaterial
          color={primary}
          emissive={primary}
          emissiveIntensity={gateway.running ? 1.2 : 0.15}
          transparent
          opacity={gateway.running ? 0.18 : 0.05}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Triple-Layer Floating Quantum Nucleus */}
      <mesh ref={nucleusRef} position={[0, 1.68, 0]}>
        <sphereGeometry args={[0.2, 20, 20]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive={primary}
          emissiveIntensity={gateway.running ? 2.6 : 0.4}
        />
      </mesh>
      <mesh ref={crystalRef} position={[0, 1.68, 0]}>
        <icosahedronGeometry args={[0.34, 0]} />
        <meshStandardMaterial
          color={tertiary}
          emissive={tertiary}
          emissiveIntensity={gateway.running ? 1.2 : 0.2}
          transparent
          opacity={0.48}
          metalness={0.4}
          roughness={0.1}
        />
      </mesh>
      <mesh ref={cageRef} position={[0, 1.68, 0]}>
        <icosahedronGeometry args={[0.46, 1]} />
        <meshStandardMaterial
          color={primary}
          emissive={primary}
          emissiveIntensity={gateway.running ? 1.45 : 0.25}
          wireframe
        />
      </mesh>

      {/* 3 Orthogonal Gimbal Gyro Rings with Node Studs */}
      <group ref={ring1Ref} position={[0, 1.68, 0]}>
        <mesh>
          <torusGeometry args={[0.66, 0.022, 12, 48]} />
          <meshStandardMaterial color={secondary} emissive={secondary} emissiveIntensity={gateway.running ? 1.35 : 0.2} />
        </mesh>
        {[0, Math.PI].map((a, idx) => (
          <mesh key={idx} position={[Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0]}>
            <sphereGeometry args={[0.042, 10, 10]} />
            <meshStandardMaterial color="#e0f2fe" emissive={primary} emissiveIntensity={2.0} />
          </mesh>
        ))}
      </group>

      <group ref={ring2Ref} position={[0, 1.68, 0]}>
        <mesh>
          <torusGeometry args={[0.8, 0.02, 12, 48]} />
          <meshStandardMaterial color={primary} emissive={primary} emissiveIntensity={gateway.running ? 1.15 : 0.2} />
        </mesh>
        {[Math.PI / 2, (3 * Math.PI) / 2].map((a, idx) => (
          <mesh key={idx} position={[Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0]}>
            <boxGeometry args={[0.065, 0.065, 0.065]} />
            <meshStandardMaterial color={tertiary} emissive={tertiary} emissiveIntensity={1.6} />
          </mesh>
        ))}
      </group>

      <group ref={ring3Ref} position={[0, 1.68, 0]}>
        <mesh>
          <torusGeometry args={[0.96, 0.015, 10, 56]} />
          <meshStandardMaterial
            color="#e2e8f0"
            emissive={tertiary}
            emissiveIntensity={gateway.running ? 0.85 : 0.15}
            metalness={0.8}
          />
        </mesh>
      </group>

      {/* 6 Orbiting Data Nodes */}
      <group ref={satellitesRef} position={[0, 1.68, 0]}>
        {[0, 1, 2, 3, 4, 5].map((si) => {
          const ang = (si * Math.PI * 2) / 6;
          const r = 1.06;
          const yOff = (si % 2 === 0 ? 1 : -1) * 0.22;
          return (
            <mesh key={si} position={[Math.cos(ang) * r, yOff, Math.sin(ang) * r]}>
              <octahedronGeometry args={[0.052, 0]} />
              <meshStandardMaterial
                color={si % 2 === 0 ? primary : secondary}
                emissive={si % 2 === 0 ? primary : secondary}
                emissiveIntensity={gateway.running ? 1.9 : 0.3}
              />
            </mesh>
          );
        })}
      </group>

      {/* Overhead Holographic Halo Crown */}
      <group ref={haloRef} position={[0, 2.86, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.64, 0.028, 12, 40]} />
          <meshStandardMaterial color={darkMetal} metalness={0.85} roughness={0.2} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.58, 0.012, 8, 40]} />
          <meshStandardMaterial color={primary} emissive={primary} emissiveIntensity={gateway.running ? 1.5 : 0.25} />
        </mesh>
      </group>

      {/* Overhead Conduit Bridges linking Server Racks into Gateway Halo */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 1.38, 2.62, -0.18]} rotation={[0, -side * 0.15, -side * 0.28]}>
            <boxGeometry args={[1.45, 0.06, 0.08]} />
            <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.28} />
          </mesh>
          <mesh position={[side * 1.38, 2.65, -0.18]} rotation={[0, -side * 0.15, -side * 0.28]}>
            <boxGeometry args={[1.38, 0.018, 0.03]} />
            <meshStandardMaterial
              color={primary}
              emissive={primary}
              emissiveIntensity={gateway.running ? 1.25 : 0.2}
            />
          </mesh>
        </group>
      ))}

      <ServerRack position={[-2.15, 0, -0.35]} active={gateway.running} theme={theme} />
      <ServerRack position={[2.15, 0, -0.35]} active={gateway.running} theme={theme} />

      <pointLight
        position={[0, 2.15, 0.45]}
        color={primary}
        intensity={gateway.running ? 5.2 : 0.9}
        distance={10.5}
      />

      <SceneText
        position={[0, 3.25, 0]}
        fontSize={0.22}
        color={theme === 'dark' ? '#e0f2fe' : '#0f172a'}
        anchorX="center"
        anchorY="middle"
      >
        {`HERMES GATEWAY ${gateway.running ? 'ONLINE' : 'OFFLINE'}`}
      </SceneText>
    </group>
  );
}

/**
 * Architectural Frosted-Glass Restroom / Washroom Pod (open ceiling for clear top-down view)
 * Located at [-8.55, 0, -5.5] in front of the left corner wall pillar.
 */
function RestroomPod({
  theme,
  lang,
  restroomOccupiedRef,
  onClick,
}: {
  theme: ThemeMode;
  lang: Language;
  restroomOccupiedRef?: MutableRefObject<boolean>;
  onClick?: () => void;
}) {
  const isDark = theme === 'dark';
  const indicatorMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const lastOccupiedRef = useRef<boolean | null>(null);

  useFrame(() => {
    if (!indicatorMatRef.current) return;
    const occupied = Boolean(restroomOccupiedRef?.current);
    // Compute once per state change — no per-frame hex parse
    if (occupied === lastOccupiedRef.current) return;
    lastOccupiedRef.current = occupied;
    const target = occupied ? OCCUPIED_HEX : FREE_HEX;
    indicatorMatRef.current.color.set(target);
    indicatorMatRef.current.emissive.set(target);
    indicatorMatRef.current.emissiveIntensity = occupied ? 2.0 : 1.1;
  });

  return (
    <group
      position={[-8.55, 0, -5.5]}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      {/* White-Slate Checkered Ceramic Tile Floor */}
      <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.7, 2.1]} />
        <meshStandardMaterial color={isDark ? '#1e293b' : '#f8fafc'} roughness={0.3} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.017, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.72, 0.78, 4]} />
        <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.4} side={THREE.DoubleSide} />
      </mesh>

      {/* Frosted Privacy Walls (back z=-1.05, front z=+1.05, left x=-0.85, partial right x=+0.85 leaving doorway open) */}
      <RoundedBox args={[1.75, 2.1, 0.08]} radius={0.02} position={[0, 1.05, -1.05]} castShadow>
        <meshStandardMaterial color={isDark ? '#1e293b' : '#cbd5e1'} roughness={0.45} metalness={0.2} />
      </RoundedBox>
      <RoundedBox args={[1.75, 2.1, 0.08]} radius={0.02} position={[0, 1.05, 1.05]} castShadow>
        <meshStandardMaterial color={isDark ? '#1e293b' : '#cbd5e1'} roughness={0.45} metalness={0.2} />
      </RoundedBox>
      <RoundedBox args={[0.08, 2.1, 2.1]} radius={0.02} position={[-0.85, 1.05, 0]} castShadow>
        <meshStandardMaterial color={isDark ? '#0f172a' : '#cbd5e1'} roughness={0.5} />
      </RoundedBox>
      {/* Front-right frosted glass screen leaving open doorway at z ∈ [0.15..1.0] */}
      <mesh position={[0.85, 1.05, -0.45]}>
        <boxGeometry args={[0.06, 2.08, 1.2]} />
        <meshStandardMaterial
          color={isDark ? '#334155' : '#bae6fd'}
          transparent
          opacity={0.55}
          metalness={0.35}
          roughness={0.2}
        />
      </mesh>
      {/* Door Frame Header + Glowing WC Sign + Occupied LED */}
      <RoundedBox args={[0.14, 0.24, 2.15]} radius={0.03} position={[0.85, 2.12, 0]}>
        <meshStandardMaterial color="#0f172a" metalness={0.65} roughness={0.3} />
      </RoundedBox>
      <SceneText
        position={[0.94, 2.12, 0.45]}
        rotation={[0, Math.PI / 2, 0]}
        fontSize={0.14}
        color="#38bdf8"
        anchorX="center"
        anchorY="middle"
      >
        {lang === 'vi' ? 'WC' : 'WC'}
      </SceneText>
      <mesh position={[0.93, 2.12, 0.12]}>
        <sphereGeometry args={[0.04, 12, 12]} />
        <meshStandardMaterial
          ref={indicatorMatRef}
          color="#10b981"
          emissive="#10b981"
          emissiveIntensity={1.1}
        />
      </mesh>

      {/* Interior Fixture 1: Porcelain Toilet */}
      <group position={[-0.45, 0, -0.62]} rotation={[0, Math.PI / 2, 0]}>
        {/* Tank */}
        <RoundedBox args={[0.42, 0.42, 0.18]} radius={0.03} position={[0, 0.56, -0.18]} castShadow>
          <meshStandardMaterial color="#f8fafc" roughness={0.22} />
        </RoundedBox>
        {/* Chrome Flush Button */}
        <mesh position={[0, 0.78, -0.18]}>
          <cylinderGeometry args={[0.025, 0.025, 0.015, 12]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
        </mesh>
        {/* Bowl Pedestal + Seat */}
        <mesh position={[0, 0.2, 0.06]} castShadow>
          <cylinderGeometry args={[0.18, 0.13, 0.38, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.4, 0.07]}>
          <torusGeometry args={[0.145, 0.032, 8, 20]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.25} />
        </mesh>
      </group>

      {/* Interior Fixture 2: Vanity Sink Counter, Mirror & Chrome Faucet */}
      <group position={[-0.48, 0, 0.48]}>
        <RoundedBox args={[0.48, 0.78, 0.76]} radius={0.025} position={[0, 0.39, 0]} castShadow>
          <meshStandardMaterial color={isDark ? '#334155' : '#64748b'} roughness={0.45} />
        </RoundedBox>
        {/* Countertop + Porcelain Basin */}
        <RoundedBox args={[0.52, 0.04, 0.8]} radius={0.01} position={[0, 0.79, 0]}>
          <meshStandardMaterial color="#f1f5f9" roughness={0.22} />
        </RoundedBox>
        <mesh position={[0.04, 0.815, 0]}>
          <cylinderGeometry args={[0.17, 0.14, 0.04, 16]} />
          <meshStandardMaterial color="#bae6fd" roughness={0.15} metalness={0.3} />
        </mesh>
        {/* Chrome Faucet */}
        <mesh position={[-0.16, 0.9, 0]}>
          <cylinderGeometry args={[0.014, 0.016, 0.18, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
        </mesh>
        <mesh position={[-0.08, 0.97, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <cylinderGeometry args={[0.01, 0.01, 0.16, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.15} />
        </mesh>
        {/* Backlit Vanity Mirror */}
        <mesh position={[-0.3, 1.38, 0]}>
          <boxGeometry args={[0.03, 0.65, 0.64]} />
          <meshStandardMaterial
            color="#e0f2fe"
            emissive="#38bdf8"
            emissiveIntensity={isDark ? 0.55 : 0.2}
            metalness={0.85}
            roughness={0.1}
          />
        </mesh>
      </group>
    </group>
  );
}

export const LabEnvironment = memo(function LabEnvironment({
  gateway,
  hostMetrics,
  activeCount,
  agents,
  kanbanTasks,
  cronJobs,
  stats,
  theme,
  lang,
  showDrone,
  showDecor,
  restroomOccupiedRef,
  onFocusTelemetry,
  onFocusCron,
  onFocusKanban,
  onFocusCore,
  onInteractBookshelf,
  onInteractStation,
}: LabEnvironmentProps) {
  const isDark = theme === 'dark';

  const floorColor = isDark ? '#0b1120' : '#dce6f2';
  const walkwayColor = isDark ? '#111b30' : '#c6d6e8';
  const wallColor = isDark ? '#0f172a' : '#eef3f9';
  const railColor = isDark ? '#111827' : '#cbd5e1';
  const gridMain = isDark ? '#1e3a5f' : '#94a3b8';
  const gridSub = isDark ? '#131d33' : '#cbd5e1';

  return (
    <group>
      {/* Expanded Lab Floor (supports up to 20 workstations comfortably) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 3.8]} receiveShadow>
        <planeGeometry args={[20, 24]} />
        <meshStandardMaterial color={floorColor} roughness={isDark ? 0.72 : 0.55} metalness={0.18} />
      </mesh>

      <gridHelper args={[24, 24, gridMain, gridSub]} position={[0, 0.005, 3.8]} />

      {/* Central Walkway */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 4.2]} receiveShadow>
        <planeGeometry args={[2.1, 17.5]} />
        <meshStandardMaterial color={walkwayColor} roughness={0.58} metalness={0.3} />
      </mesh>
      {[-1.08, 1.08].map((x, idx) => (
        <mesh key={idx} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.012, 4.2]}>
          <planeGeometry args={[0.04, 17.5]} />
          <meshStandardMaterial
            color="#0284c7"
            emissive="#38bdf8"
            emissiveIntensity={isDark ? 0.95 : 0.45}
          />
        </mesh>
      ))}

      {/* Back Architectural Wall with Real Transparent Panoramic Window Opening */}
      <group position={[0, 0, -7.2]}>
        <mesh position={[-8.9, 2.2, 0]} receiveShadow>
          <boxGeometry args={[2.2, 4.4, 0.25]} />
          <meshStandardMaterial color={wallColor} roughness={0.78} metalness={0.15} />
        </mesh>
        <mesh position={[3.5, 2.2, 0]} receiveShadow>
          <boxGeometry args={[13.0, 4.4, 0.25]} />
          <meshStandardMaterial color={wallColor} roughness={0.78} metalness={0.15} />
        </mesh>
        <mesh position={[-5.4, 0.425, 0]} receiveShadow>
          <boxGeometry args={[4.8, 0.85, 0.25]} />
          <meshStandardMaterial color={wallColor} roughness={0.78} metalness={0.15} />
        </mesh>
        <mesh position={[-5.4, 3.825, 0]} receiveShadow>
          <boxGeometry args={[4.8, 1.15, 0.25]} />
          <meshStandardMaterial color={wallColor} roughness={0.78} metalness={0.15} />
        </mesh>

        <mesh position={[0, 3.85, 0.14]}>
          <boxGeometry args={[18.8, 0.06, 0.03]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0ea5e9"
            emissiveIntensity={isDark ? 1.25 : 0.4}
          />
        </mesh>
        {isDark && (
          <mesh position={[0, 3.85, -0.14]}>
            <boxGeometry args={[18.8, 0.08, 0.04]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={1.4} />
          </mesh>
        )}

        <SceneText
          position={[0, 4.12, 0.15]}
          fontSize={0.3}
          color={isDark ? '#7dd3fc' : '#0369a1'}
          anchorX="center"
          anchorY="middle"
          letterSpacing={0.07}
        >
          HERMES OFFICE 3D // MULTI-AGENT OBSERVATORY
        </SceneText>

        {/* Transparent Panoramic Glass Window looking out to Trees & Sky */}
        <group position={[-5.4, 2.05, 0]}>
          <mesh position={[0, 1.18, 0]}>
            <boxGeometry args={[4.86, 0.08, 0.28]} />
            <meshStandardMaterial color={isDark ? '#1e293b' : '#475569'} metalness={0.6} />
          </mesh>
          <mesh position={[0, -1.18, 0]}>
            <boxGeometry args={[4.86, 0.08, 0.28]} />
            <meshStandardMaterial color={isDark ? '#1e293b' : '#475569'} metalness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.07, 2.34, 0.26]} />
            <meshStandardMaterial color="#334155" metalness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[4.76, 2.32, 0.04]} />
            <meshStandardMaterial
              color={isDark ? '#0ea5e9' : '#e0f2fe'}
              transparent
              opacity={isDark ? 0.14 : 0.2}
              metalness={0.85}
              roughness={0.08}
            />
          </mesh>
        </group>
      </group>

      {/* Night Interior Overhead Suspended Light Bars */}
      {[-5.0, 5.0].map((lx, idx) => (
        <group key={idx} position={[lx, 4.3, 1.6]}>
          <mesh>
            <boxGeometry args={[0.16, 0.06, 7.6]} />
            <meshStandardMaterial
              color={isDark ? '#e0f2fe' : '#94a3b8'}
              emissive={isDark ? '#38bdf8' : '#ffffff'}
              emissiveIntensity={isDark ? 1.35 : 0.2}
            />
          </mesh>
        </group>
      ))}

      {/* Live 3D Token & Telemetry Wallboard */}
      <TelemetryWallboard
        stats={stats}
        hostMetrics={hostMetrics}
        agents={agents}
        theme={theme}
        lang={lang}
        onClick={onFocusTelemetry}
      />

      {/* Left Glass Partition + Live Kanban.db Board */}
      <group position={[-9.6, 0, 3.8]}>
        <mesh position={[0, 0.55, 0]} receiveShadow>
          <boxGeometry args={[0.22, 1.1, 22]} />
          <meshStandardMaterial color={railColor} roughness={0.7} metalness={0.25} />
        </mesh>
        <mesh position={[0, 1.9, 0]}>
          <boxGeometry args={[0.08, 1.6, 21.6]} />
          <meshStandardMaterial
            color={isDark ? '#1e293b' : '#bae6fd'}
            transparent
            opacity={isDark ? 0.28 : 0.35}
            metalness={0.8}
            roughness={0.1}
          />
        </mesh>
      </group>
      <KanbanWallboard
        kanbanTasks={kanbanTasks}
        theme={theme}
        lang={lang}
        onClick={onFocusKanban}
      />

      {/* Right Glass Partition */}
      <group position={[9.6, 0, 3.8]}>
        <mesh position={[0, 0.55, 0]} receiveShadow>
          <boxGeometry args={[0.22, 1.1, 22]} />
          <meshStandardMaterial color={railColor} roughness={0.7} metalness={0.25} />
        </mesh>
        <mesh position={[0, 1.9, 0]}>
          <boxGeometry args={[0.08, 1.6, 21.6]} />
          <meshStandardMaterial
            color={isDark ? '#1e293b' : '#bae6fd'}
            transparent
            opacity={isDark ? 0.28 : 0.35}
            metalness={0.8}
            roughness={0.1}
          />
        </mesh>
      </group>

      {/* 3D Cron Dispatch Station */}
      <CronDispatchStation cronJobs={cronJobs} theme={theme} lang={lang} onClick={onFocusCron} />

      {/* Technical Bookshelf on Right Side (Clickable -> Open Knowledge/Logs) */}
      <group
        position={[9.15, 0, 3.4]}
        rotation={[0, -Math.PI / 2, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onInteractBookshelf?.();
        }}
      >
        <RoundedBox args={[1.8, 1.85, 0.42]} radius={0.03} position={[0, 0.92, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={isDark ? '#1e293b' : '#64748b'} roughness={0.6} />
        </RoundedBox>
        {[0.45, 0.95, 1.45].map((sy, si) => (
          <group key={si} position={[0, sy, 0.05]}>
            {[-0.55, -0.3, -0.05, 0.22, 0.48].map((bx, bi) => (
              <mesh key={bi} position={[bx, 0, 0]} castShadow>
                <boxGeometry args={[0.16, 0.28, 0.26]} />
                <meshStandardMaterial
                  color={['#38bdf8', '#818cf8', '#10b981', '#f59e0b', '#e2e8f0'][(si + bi) % 5]}
                  roughness={0.5}
                />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* Detailed Coffee & Hydration Break Station */}
      <group
        position={[8.1, 0, -5.6]}
        rotation={[0, -0.3, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onInteractStation?.('coffee');
        }}
      >
        {/* Main Counter Cabinet */}
        <RoundedBox args={[1.95, 0.92, 0.8]} radius={0.04} position={[0, 0.46, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={isDark ? '#1e293b' : '#475569'} roughness={0.5} metalness={0.25} />
        </RoundedBox>
        {/* Brushed Stone Countertop */}
        <RoundedBox args={[2.02, 0.04, 0.84]} radius={0.015} position={[0, 0.93, 0]}>
          <meshStandardMaterial color={isDark ? '#334155' : '#e2e8f0'} roughness={0.3} metalness={0.2} />
        </RoundedBox>
        {/* Dual-Group Espresso Machine */}
        <group position={[-0.45, 0.95, 0]}>
          <RoundedBox args={[0.48, 0.44, 0.38]} radius={0.03} position={[0, 0.22, 0]} castShadow>
            <meshStandardMaterial color="#1e293b" metalness={0.85} roughness={0.22} />
          </RoundedBox>
          {/* Chrome Grouphead & Portafilter Handle */}
          <mesh position={[0, 0.24, 0.2]}>
            <cylinderGeometry args={[0.045, 0.045, 0.06, 14]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.95} roughness={0.15} />
          </mesh>
          <mesh position={[0, 0.22, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.012, 0.014, 0.14, 10]} />
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
          {/* Pressure Status Bar */}
          <mesh position={[0, 0.36, 0.195]}>
            <boxGeometry args={[0.2, 0.035, 0.015]} />
            <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1.4} />
          </mesh>
          {/* Cup beneath Spout */}
          <mesh position={[0, 0.06, 0.16]}>
            <cylinderGeometry args={[0.038, 0.032, 0.08, 12]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
        </group>

        {/* Ready Ceramic Mugs & Pastry Tray */}
        {[0.18, 0.38, 0.58].map((mx, i) => (
          <mesh key={i} position={[mx, 1.0, 0.12]} castShadow>
            <cylinderGeometry args={[0.046, 0.04, 0.1, 12]} />
            <meshStandardMaterial color={['#f8fafc', '#38bdf8', '#f59e0b'][i]} roughness={0.35} />
          </mesh>
        ))}

        {/* Tall Water Cooler / Hydration Dispenser beside Counter */}
        <group position={[1.28, 0, 0.02]}>
          <RoundedBox args={[0.42, 0.96, 0.42]} radius={0.03} position={[0, 0.48, 0]} castShadow>
            <meshStandardMaterial color={isDark ? '#e2e8f0' : '#f8fafc'} roughness={0.35} />
          </RoundedBox>
          <mesh position={[0, 0.68, 0.215]}>
            <boxGeometry args={[0.26, 0.24, 0.02]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} />
          </mesh>
          {/* Translucent 5-Gallon Blue Water Jug */}
          <mesh position={[0, 1.24, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.16, 0.52, 16]} />
            <meshStandardMaterial
              color="#38bdf8"
              transparent
              opacity={0.55}
              metalness={0.2}
              roughness={0.12}
            />
          </mesh>
        </group>
      </group>

      {/* Restroom / Washroom Pod on Left Wing Front */}
      <RestroomPod
        theme={theme}
        lang={lang}
        restroomOccupiedRef={restroomOccupiedRef}
        onClick={() => onInteractStation?.('restroom')}
      />

      {/* Decorative Plants */}
      <LabPlant position={[-6.85, 0, -6.35]} />
      <LabPlant position={[-8.4, 0, 12.8]} />
      <LabPlant position={[8.4, 0, 12.8]} />

      {/* Upgraded Central Gateway Core */}
      <GatewayCore
        gateway={gateway}
        activeCount={activeCount}
        theme={theme}
        onClick={() => {
          onFocusCore?.();
          onInteractStation?.('core');
        }}
      />

      {/* Autonomous Patrol Drone */}
      {showDrone && <PatrolDrone />}

      {/* Decor: fish tank + token wall TV (t_b873ad95, Settings toggle) */}
      {showDecor && (
        <>
          <FishTank theme={theme} />
          <TokenWallTV stats={stats} agents={agents} lang={lang} />
        </>
      )}
    </group>
  );
});
