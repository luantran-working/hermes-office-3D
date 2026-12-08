import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox, Text } from '@react-three/drei';
import * as THREE from 'three';
import {
  AgentNode,
  CronJobInfo,
  GatewayStatus,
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
  activeCount: number;
  agents: AgentNode[];
  kanbanTasks: KanbanTask[];
  cronJobs: CronJobInfo[];
  stats: SystemStats;
  theme: ThemeMode;
  lang: Language;
  showDrone: boolean;
  onFocusTelemetry: () => void;
  onFocusCron: () => void;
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
  const ledRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(({ clock }) => {
    if (ledRef.current) {
      const pulse = 0.7 + 0.5 * Math.sin(clock.getElapsedTime() * 4.2 + position[0]);
      ledRef.current.emissiveIntensity = active ? pulse * 1.4 : 0.2;
    }
  });

  return (
    <group position={position}>
      <RoundedBox args={[0.9, 2.3, 0.8]} radius={0.04} position={[0, 1.15, 0]} castShadow receiveShadow>
        <meshStandardMaterial
          color={theme === 'dark' ? '#0f172a' : '#334155'}
          metalness={0.6}
          roughness={0.35}
        />
      </RoundedBox>
      <mesh position={[0, 1.15, 0.405]}>
        <boxGeometry args={[0.78, 2.08, 0.02]} />
        <meshStandardMaterial
          color="#020617"
          transparent
          opacity={0.7}
          metalness={0.8}
          roughness={0.15}
        />
      </mesh>
      {[-0.7, -0.35, 0, 0.35, 0.7].map((yOffset, idx) => (
        <group key={idx} position={[0, 1.15 + yOffset, 0.36]}>
          <mesh>
            <boxGeometry args={[0.66, 0.16, 0.05]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[-0.22, 0, 0.03]}>
            <boxGeometry args={[0.14, 0.03, 0.02]} />
            <meshStandardMaterial
              ref={idx === 0 ? ledRef : undefined}
              color={active ? '#38bdf8' : '#475569'}
              emissive={active ? '#0ea5e9' : '#1e293b'}
              emissiveIntensity={active ? 1.2 : 0.2}
            />
          </mesh>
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

function TelemetryWallboard({
  stats,
  agents,
  theme,
  lang,
  onClick,
}: {
  stats: SystemStats;
  agents: AgentNode[];
  theme: ThemeMode;
  lang: Language;
  onClick: () => void;
}) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 460;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { canvas: c, texture: t };
  }, []);

  const tickRef = useRef(0);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawTelemetryBoard(ctx, canvas.width, canvas.height, stats, agents, tickRef.current, theme, lang);
      texture.needsUpdate = true;
    }
  }, [canvas, texture, stats, agents, theme, lang]);

  useFrame(({ clock }) => {
    const step = Math.floor(clock.getElapsedTime() * 2);
    if (step !== tickRef.current) {
      tickRef.current = step;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        drawTelemetryBoard(ctx, canvas.width, canvas.height, stats, agents, step, theme, lang);
        texture.needsUpdate = true;
      }
    }
  });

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
}: {
  kanbanTasks: KanbanTask[];
  theme: ThemeMode;
  lang: Language;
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
    <group position={[-9.42, 1.95, -1.6]} rotation={[0, Math.PI / 2, 0]}>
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
    c.width = 560;
    c.height = 340;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { canvas: c, texture: t };
  }, []);

  const tickRef = useRef(0);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawCronStationBoard(ctx, canvas.width, canvas.height, cronJobs, tickRef.current, lang);
      texture.needsUpdate = true;
    }
  }, [canvas, texture, cronJobs, lang]);

  useFrame(({ clock }) => {
    const step = Math.floor(clock.getElapsedTime());
    if (step !== tickRef.current) {
      tickRef.current = step;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        drawCronStationBoard(ctx, canvas.width, canvas.height, cronJobs, step, lang);
        texture.needsUpdate = true;
      }
    }
  });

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
      {/* Dispatch Kiosk Pedestal */}
      <RoundedBox args={[2.3, 1.0, 0.65]} radius={0.04} position={[0, 0.5, 0]} castShadow receiveShadow>
        <meshStandardMaterial
          color={theme === 'dark' ? '#0f172a' : '#334155'}
          metalness={0.5}
          roughness={0.35}
        />
      </RoundedBox>
      {/* Screen Panel */}
      <RoundedBox args={[2.35, 1.42, 0.1]} radius={0.04} position={[0, 1.75, 0]} castShadow>
        <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.3} />
      </RoundedBox>
      <mesh position={[0, 1.75, 0.056]}>
        <planeGeometry args={[2.18, 1.28]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      {/* Beacon */}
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

function GatewayCore({
  gateway,
  activeCount,
  theme,
}: {
  gateway: GatewayStatus;
  activeCount: number;
  theme: ThemeMode;
}) {
  const orbRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const speed = gateway.running ? 0.8 + activeCount * 0.35 : 0.15;
    if (orbRef.current) {
      orbRef.current.rotation.y = t * speed;
      orbRef.current.rotation.x = Math.sin(t * 0.7) * 0.25;
      orbRef.current.position.y = 1.65 + Math.sin(t * 2.0) * 0.07;
    }
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z = t * speed * 1.1;
      ring1Ref.current.rotation.x = Math.PI / 3;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z = -t * speed * 0.9;
      ring2Ref.current.rotation.y = Math.PI / 4;
    }
  });

  const coreColor = gateway.running ? '#38bdf8' : '#64748b';

  return (
    <group position={GATEWAY_CORE_POS}>
      <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[1.35, 1.5, 0.24, 32]} />
        <meshStandardMaterial
          color={theme === 'dark' ? '#0f172a' : '#334155'}
          metalness={0.7}
          roughness={0.3}
        />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <ringGeometry args={[1.15, 1.32, 48]} />
        <meshStandardMaterial
          color={coreColor}
          emissive={coreColor}
          emissiveIntensity={gateway.running ? 1.5 : 0.3}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.55, 0.7, 0.65, 24]} />
        <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.3} />
      </mesh>

      <mesh ref={orbRef} position={[0, 1.65, 0]}>
        <icosahedronGeometry args={[0.42, 1]} />
        <meshStandardMaterial
          color={coreColor}
          emissive={coreColor}
          emissiveIntensity={gateway.running ? 1.4 : 0.2}
          wireframe
        />
      </mesh>

      <mesh ref={ring1Ref} position={[0, 1.65, 0]}>
        <torusGeometry args={[0.7, 0.02, 12, 48]} />
        <meshStandardMaterial
          color="#818cf8"
          emissive="#818cf8"
          emissiveIntensity={gateway.running ? 1.2 : 0.2}
        />
      </mesh>
      <mesh ref={ring2Ref} position={[0, 1.65, 0]}>
        <torusGeometry args={[0.85, 0.018, 12, 48]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#38bdf8"
          emissiveIntensity={gateway.running ? 1.0 : 0.2}
        />
      </mesh>

      <ServerRack position={[-2.15, 0, -0.35]} active={gateway.running} theme={theme} />
      <ServerRack position={[2.15, 0, -0.35]} active={gateway.running} theme={theme} />

      <pointLight
        position={[0, 2.1, 0.4]}
        color={coreColor}
        intensity={gateway.running ? 4.2 : 0.8}
        distance={9}
      />

      <Text
        position={[0, 2.75, 0]}
        fontSize={0.21}
        color={theme === 'dark' ? '#e0f2fe' : '#0f172a'}
        anchorX="center"
        anchorY="middle"
      >
        {`HERMES GATEWAY ${gateway.running ? 'ONLINE' : 'OFFLINE'}`}
      </Text>
    </group>
  );
}

export function LabEnvironment({
  gateway,
  activeCount,
  agents,
  kanbanTasks,
  cronJobs,
  stats,
  theme,
  lang,
  showDrone,
  onFocusTelemetry,
  onFocusCron,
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
        {/* Left wall pillar (x: -10 .. -7.8) */}
        <mesh position={[-8.9, 2.2, 0]} receiveShadow>
          <boxGeometry args={[2.2, 4.4, 0.25]} />
          <meshStandardMaterial color={wallColor} roughness={0.78} metalness={0.15} />
        </mesh>
        {/* Right wall section behind Gateway & Telemetry Board (x: -3.0 .. +10) */}
        <mesh position={[3.5, 2.2, 0]} receiveShadow>
          <boxGeometry args={[13.0, 4.4, 0.25]} />
          <meshStandardMaterial color={wallColor} roughness={0.78} metalness={0.15} />
        </mesh>
        {/* Window bottom sill (x: -7.8 .. -3.0, y: 0 .. 0.85) */}
        <mesh position={[-5.4, 0.425, 0]} receiveShadow>
          <boxGeometry args={[4.8, 0.85, 0.25]} />
          <meshStandardMaterial color={wallColor} roughness={0.78} metalness={0.15} />
        </mesh>
        {/* Window top header (x: -7.8 .. -3.0, y: 3.25 .. 4.4) */}
        <mesh position={[-5.4, 3.825, 0]} receiveShadow>
          <boxGeometry args={[4.8, 1.15, 0.25]} />
          <meshStandardMaterial color={wallColor} roughness={0.78} metalness={0.15} />
        </mesh>

        {/* Glowing Horizontal Wall Trim */}
        <mesh position={[0, 3.85, 0.14]}>
          <boxGeometry args={[18.8, 0.06, 0.03]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0ea5e9"
            emissiveIntensity={isDark ? 1.25 : 0.4}
          />
        </mesh>
        {/* Exterior Back Wall Accent Light Strip (visible from outside at night) */}
        {isDark && (
          <mesh position={[0, 3.85, -0.14]}>
            <boxGeometry args={[18.8, 0.08, 0.04]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={1.4} />
          </mesh>
        )}

        <Text
          position={[0, 4.12, 0.15]}
          fontSize={0.3}
          color={isDark ? '#7dd3fc' : '#0369a1'}
          anchorX="center"
          anchorY="middle"
          letterSpacing={0.07}
        >
          HERMES LABS // MULTI-AGENT OBSERVATORY
        </Text>

        {/* Transparent Panoramic Glass Window looking out to Trees & Sky */}
        <group position={[-5.4, 2.05, 0]}>
          {/* Outer Aluminum Frame */}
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
          {/* Real Transparent Glass */}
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
      <KanbanWallboard kanbanTasks={kanbanTasks} theme={theme} lang={lang} />

      {/* Right Glass Partition + Cron Dispatch Station + Bookshelf */}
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

      {/* Technical Bookshelf on Right Side */}
      <group position={[9.15, 0, 3.4]} rotation={[0, -Math.PI / 2, 0]}>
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

      {/* Coffee & Break Station */}
      <group position={[8.1, 0, -5.6]} rotation={[0, -0.3, 0]}>
        <RoundedBox args={[1.9, 0.92, 0.78]} radius={0.04} position={[0, 0.46, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={isDark ? '#1e293b' : '#475569'} roughness={0.5} metalness={0.25} />
        </RoundedBox>
        <RoundedBox args={[0.42, 0.42, 0.36]} radius={0.03} position={[-0.4, 1.13, 0]} castShadow>
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
        </RoundedBox>
        <mesh position={[-0.4, 1.18, 0.19]}>
          <boxGeometry args={[0.14, 0.04, 0.02]} />
          <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1.2} />
        </mesh>
        {[0.25, 0.5].map((mx, i) => (
          <mesh key={i} position={[mx, 0.98, 0.1]} castShadow>
            <cylinderGeometry args={[0.05, 0.045, 0.11, 12]} />
            <meshStandardMaterial color={i === 0 ? '#f8fafc' : '#38bdf8'} roughness={0.4} />
          </mesh>
        ))}
      </group>

      {/* Plants */}
      <LabPlant position={[-8.3, 0, -6.1]} />
      <LabPlant position={[-8.4, 0, 12.8]} />
      <LabPlant position={[8.4, 0, 12.8]} />

      {/* Central Gateway Hub */}
      <GatewayCore gateway={gateway} activeCount={activeCount} theme={theme} />

      {/* Autonomous Patrol Drone */}
      {showDrone && <PatrolDrone />}
    </group>
  );
}
