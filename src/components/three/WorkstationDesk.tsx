import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { SceneText } from './SceneText';
import * as THREE from 'three';
import { AgentNode, ThemeMode } from '../../types/hermes';
import { Language } from '../../utils/i18n';
import { DeskPlacement, getStatusMeta } from '../../utils/labLayout';
import {
  drawAgentPrimaryScreen,
  drawAgentSecondaryScreen,
} from '../../utils/screenTextures';

interface WorkstationDeskProps {
  agent: AgentNode;
  placement: DeskPlacement;
  selected: boolean;
  theme: ThemeMode;
  lang: Language;
  onSelect: (id: string) => void;
  onDoubleClick?: (id: string) => void;
}

/**
 * Detailed 65% mechanical keyboard with tilted aluminum case, sculpted keycaps,
 * RGB switch plate, artisan Esc/Enter/Spacebar keys, wrist rest, and coiled cable.
 */
const MechanicalKeyboard = memo(function MechanicalKeyboard({
  accentColor,
  isActive,
  isDark,
}: {
  accentColor: string;
  isActive: boolean;
  isDark: boolean;
}) {
  const keyMeshRef = useRef<THREE.InstancedMesh>(null);
  const pulseKeyRef = useRef<THREE.Mesh>(null);

  // Precompute local coordinates for 5 rows of 65% keycaps (rendered in 1 instancedMesh)
  const keyPositions = useMemo(() => {
    const coords: Array<{ x: number; z: number; sx: number }> = [];
    const cols = 14;
    const rows = 4;
    const startX = -0.195;
    const startZ = -0.052;
    const stepX = 0.03;
    const stepZ = 0.029;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Leave room for Esc (r=0, c=0), Enter (r=2, c=12..13), and Shift/Arrows
        if (r === 0 && c === 0) continue;
        if (r === 2 && c >= 12) continue;
        coords.push({
          x: startX + c * stepX,
          z: startZ + r * stepZ,
          sx: 0.023,
        });
      }
    }
    // Bottom modifiers around spacebar
    [-0.19, -0.155, -0.12, 0.06, 0.095, 0.145, 0.175, 0.205].forEach((bx) => {
      coords.push({ x: bx, z: startZ + 4 * stepZ, sx: 0.025 });
    });
    return coords;
  }, []);

  useEffect(() => {
    const mesh = keyMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    keyPositions.forEach((kp, idx) => {
      dummy.position.set(kp.x, 0.017, kp.z);
      dummy.scale.set(kp.sx / 0.023, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [keyPositions]);

  useFrame(({ clock }) => {
    if (!pulseKeyRef.current) return;
    const t = clock.getElapsedTime();
    if (isActive) {
      const idx = Math.floor(t * 9.5) % keyPositions.length;
      const kp = keyPositions[idx];
      pulseKeyRef.current.visible = true;
      pulseKeyRef.current.position.set(kp.x, 0.02, kp.z);
    } else {
      pulseKeyRef.current.visible = false;
    }
  });

  return (
    <group position={[-0.08, 0.778, 0.16]}>
      {/* Padded Wrist Rest in front of keyboard */}
      <RoundedBox args={[0.45, 0.016, 0.068]} radius={0.006} position={[0, 0.004, 0.125]} castShadow>
        <meshStandardMaterial color={isDark ? '#334155' : '#475569'} roughness={0.82} />
      </RoundedBox>

      {/* Tilted CNC Keyboard Assembly */}
      <group rotation={[0.075, 0, 0]}>
        {/* Aluminum Bottom Frame */}
        <RoundedBox args={[0.46, 0.022, 0.165]} radius={0.006} castShadow>
          <meshStandardMaterial
            color={isDark ? '#1e293b' : '#334155'}
            metalness={0.75}
            roughness={0.28}
          />
        </RoundedBox>

        {/* RGB Perimeter Diffuser Strip */}
        <mesh position={[0, -0.004, 0]}>
          <boxGeometry args={[0.466, 0.005, 0.171]} />
          <meshStandardMaterial
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={isActive ? 1.55 : 0.45}
          />
        </mesh>

        {/* Illuminated Switch Plate beneath Keycaps */}
        <mesh position={[0, 0.011, 0]}>
          <boxGeometry args={[0.435, 0.004, 0.145]} />
          <meshStandardMaterial
            color="#020617"
            emissive={accentColor}
            emissiveIntensity={isActive ? 0.95 : 0.28}
          />
        </mesh>

        {/* Sculpted PBT Keycap Cluster (1 instanced draw call) */}
        <instancedMesh ref={keyMeshRef} args={[undefined, undefined, keyPositions.length]} castShadow>
          <boxGeometry args={[0.023, 0.011, 0.023]} />
          <meshStandardMaterial
            color={isDark ? '#0f172a' : '#e2e8f0'}
            roughness={0.45}
            metalness={0.12}
          />
        </instancedMesh>

        {/* Artisan Coral ESC Keycap */}
        <mesh position={[-0.195, 0.018, -0.052]} castShadow>
          <boxGeometry args={[0.024, 0.013, 0.024]} />
          <meshStandardMaterial
            color="#f43f5e"
            emissive="#e11d48"
            emissiveIntensity={isActive ? 0.45 : 0.15}
            roughness={0.4}
          />
        </mesh>

        {/* Accent Enter Keycap */}
        <mesh position={[0.18, 0.018, 0.006]} castShadow>
          <boxGeometry args={[0.048, 0.013, 0.024]} />
          <meshStandardMaterial
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={isActive ? 0.65 : 0.2}
            roughness={0.35}
          />
        </mesh>

        {/* Wide Spacebar Keycap */}
        <mesh position={[-0.03, 0.018, 0.064]} castShadow>
          <boxGeometry args={[0.145, 0.012, 0.024]} />
          <meshStandardMaterial color={isDark ? '#334155' : '#94a3b8'} roughness={0.42} />
        </mesh>

        {/* Reactive Live Typing Key Flash */}
        <mesh ref={pulseKeyRef} visible={false}>
          <boxGeometry args={[0.024, 0.012, 0.024]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive={accentColor}
            emissiveIntensity={2.2}
          />
        </mesh>
      </group>

      {/* Coiled Aviator Cable */}
      <group position={[-0.14, 0.005, -0.105]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.01, 0.01, 0.11, 10]} />
          <meshStandardMaterial color={accentColor} metalness={0.4} roughness={0.45} />
        </mesh>
        <mesh position={[0.075, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.009, 0.009, 0.035, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[0.125, 0, -0.055]} rotation={[Math.PI / 2, 0, -0.35]}>
          <cylinderGeometry args={[0.004, 0.004, 0.13, 8]} />
          <meshStandardMaterial color="#64748b" roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
});

export const WorkstationDesk = memo(function WorkstationDesk({
  agent,
  placement,
  selected,
  theme,
  lang,
  onSelect,
  onDoubleClick,
}: WorkstationDeskProps) {
  const ringRef = useRef<THREE.Mesh>(null);
  const beaconRef = useRef<THREE.MeshStandardMaterial>(null);
  const fan1Ref = useRef<THREE.Mesh>(null);
  const fan2Ref = useRef<THREE.Mesh>(null);
  const tickRef = useRef(-1);
  const statusMeta = getStatusMeta(agent.status, lang);
  const isActive =
    agent.status === 'thinking' ||
    agent.status === 'tool_use' ||
    agent.status === 'working';
  const isDark = theme === 'dark';

  const { primaryCanvas, primaryTex, secondaryCanvas, secondaryTex } = useMemo(() => {
    const pc = document.createElement('canvas');
    pc.width = 420;
    pc.height = 240;
    const pt = new THREE.CanvasTexture(pc);
    pt.colorSpace = THREE.SRGBColorSpace;

    const sc = document.createElement('canvas');
    sc.width = 200;
    sc.height = 240;
    const st = new THREE.CanvasTexture(sc);
    st.colorSpace = THREE.SRGBColorSpace;

    return {
      primaryCanvas: pc,
      primaryTex: pt,
      secondaryCanvas: sc,
      secondaryTex: st,
    };
  }, []);

  useEffect(() => {
    const pctx = primaryCanvas.getContext('2d');
    const sctx = secondaryCanvas.getContext('2d');
    const step = Math.max(0, tickRef.current);
    if (pctx) {
      drawAgentPrimaryScreen(pctx, primaryCanvas.width, primaryCanvas.height, agent, step, lang);
      primaryTex.needsUpdate = true;
    }
    if (sctx) {
      drawAgentSecondaryScreen(sctx, secondaryCanvas.width, secondaryCanvas.height, agent, step, lang);
      secondaryTex.needsUpdate = true;
    }
  }, [primaryCanvas, primaryTex, secondaryCanvas, secondaryTex, agent, lang]);

  useEffect(
    () => () => {
      primaryTex.dispose();
      secondaryTex.dispose();
    },
    [primaryTex, secondaryTex]
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringRef.current) {
      const s = selected ? 1.04 + 0.04 * Math.sin(t * 3.5) : 1.0;
      ringRef.current.scale.set(s, s, 1);
    }
    if (beaconRef.current && agent.has_error) {
      beaconRef.current.emissiveIntensity = 0.6 + 1.8 * Math.abs(Math.sin(t * 6.0));
    }
    if (fan1Ref.current) {
      fan1Ref.current.rotation.z = t * (isActive ? 14 : 4);
    }
    if (fan2Ref.current) {
      fan2Ref.current.rotation.z = -t * (isActive ? 14 : 4);
    }

    // Update animated code/metrics on screens (~3 FPS when active, ~0.5 FPS when idle)
    const rate = isActive ? 3 : 0.5;
    const step = Math.floor(t * rate);
    if (step !== tickRef.current) {
      tickRef.current = step;
      const pctx = primaryCanvas.getContext('2d');
      const sctx = secondaryCanvas.getContext('2d');
      if (pctx) {
        drawAgentPrimaryScreen(pctx, primaryCanvas.width, primaryCanvas.height, agent, step, lang);
        primaryTex.needsUpdate = true;
      }
      if (sctx) {
        drawAgentSecondaryScreen(sctx, secondaryCanvas.width, secondaryCanvas.height, agent, step, lang);
        secondaryTex.needsUpdate = true;
      }
    }
  });

  return (
    <group
      position={placement.position}
      rotation={[0, placement.rotationY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(agent.id);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick?.(agent.id);
      }}
    >
      {/* Floor Status / Error / Selection Ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0.2]}>
        <ringGeometry args={[1.12, selected ? 1.24 : 1.19, 48]} />
        <meshStandardMaterial
          color={selected ? '#ffffff' : agent.has_error ? '#ef4444' : statusMeta.color}
          emissive={agent.has_error ? '#ef4444' : statusMeta.color}
          emissiveIntensity={selected ? 1.8 : agent.has_error ? 1.6 : isActive ? 1.1 : 0.25}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Red Error Alert Beacon on Desk Corner when agent has errors */}
      {agent.has_error && (
        <group position={[-0.78, 0.77, -0.34]}>
          <mesh position={[0, 0.03, 0]}>
            <cylinderGeometry args={[0.045, 0.055, 0.06, 12]} />
            <meshStandardMaterial color="#1e293b" metalness={0.6} />
          </mesh>
          <mesh position={[0, 0.09, 0]}>
            <sphereGeometry args={[0.042, 14, 14]} />
            <meshStandardMaterial
              ref={beaconRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={1.8}
            />
          </mesh>
          <pointLight position={[0, 0.16, 0]} color="#ef4444" intensity={1.1} distance={2.5} />
        </group>
      )}

      {/* Desk Top */}
      <RoundedBox
        args={[1.86, 0.06, 0.94]}
        radius={0.025}
        position={[0, 0.74, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={isDark ? '#1e293b' : '#f1f5f9'}
          roughness={isDark ? 0.42 : 0.35}
          metalness={isDark ? 0.25 : 0.1}
        />
      </RoundedBox>

      {/* Front LED Status Strip + Mini Token Activity Gauge */}
      <mesh position={[0, 0.74, -0.472]}>
        <boxGeometry args={[1.62, 0.022, 0.015]} />
        <meshStandardMaterial
          color={statusMeta.color}
          emissive={statusMeta.color}
          emissiveIntensity={isActive ? 1.4 : isDark ? 0.25 : 0.4}
        />
      </mesh>
      <mesh position={[0, 0.773, 0.45]}>
        <boxGeometry
          args={[
            Math.max(0.12, Math.min(1.1, ((agent.input_tokens + agent.output_tokens) / 250000) * 1.1)),
            0.008,
            0.018,
          ]}
        />
        <meshStandardMaterial
          color={statusMeta.color}
          emissive={statusMeta.color}
          emissiveIntensity={isActive ? 1.2 : 0.35}
        />
      </mesh>

      {/* Desk Legs + Cable Management Crossbar */}
      {[
        [-0.84, 0.36, -0.37],
        [0.84, 0.36, -0.37],
        [-0.84, 0.36, 0.37],
        [0.84, 0.36, 0.37],
      ].map(([lx, ly, lz], i) => (
        <mesh key={i} position={[lx, ly, lz]} castShadow>
          <boxGeometry args={[0.05, 0.72, 0.05]} />
          <meshStandardMaterial color={isDark ? '#475569' : '#64748b'} metalness={0.75} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 0.64, -0.34]}>
        <boxGeometry args={[1.64, 0.05, 0.08]} />
        <meshStandardMaterial color="#0f172a" metalness={0.55} roughness={0.45} />
      </mesh>

      {/* Under-Desk Glass-Panel Workstation PC Tower */}
      <group position={[0.64, 0.24, -0.04]}>
        <RoundedBox args={[0.21, 0.44, 0.44]} radius={0.02} castShadow receiveShadow>
          <meshStandardMaterial color="#0f172a" metalness={0.65} roughness={0.3} />
        </RoundedBox>
        {/* Front Mesh & RGB Strip */}
        <mesh position={[0, 0, 0.222]}>
          <boxGeometry args={[0.17, 0.38, 0.008]} />
          <meshStandardMaterial color="#1e293b" roughness={0.85} />
        </mesh>
        <mesh position={[-0.08, 0, 0.225]}>
          <boxGeometry args={[0.012, 0.38, 0.008]} />
          <meshStandardMaterial
            color={statusMeta.color}
            emissive={statusMeta.color}
            emissiveIntensity={isActive ? 1.5 : 0.4}
          />
        </mesh>
        {/* Tempered Glass Left Side + Spinning RGB Fans + GPU Bar */}
        <mesh position={[-0.107, 0, 0]}>
          <boxGeometry args={[0.006, 0.36, 0.36]} />
          <meshStandardMaterial color="#020617" transparent opacity={0.68} metalness={0.9} roughness={0.1} />
        </mesh>
        <mesh position={[-0.075, -0.03, 0.02]}>
          <boxGeometry args={[0.035, 0.022, 0.24]} />
          <meshStandardMaterial
            color={statusMeta.color}
            emissive={statusMeta.color}
            emissiveIntensity={isActive ? 1.3 : 0.35}
          />
        </mesh>
        {[0.09, -0.11].map((fy, fi) => (
          <mesh
            key={fi}
            ref={fi === 0 ? fan1Ref : fan2Ref}
            position={[-0.095, fy, 0.14]}
            rotation={[0, Math.PI / 2, 0]}
          >
            <boxGeometry args={[0.09, 0.016, 0.01]} />
            <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.9} />
          </mesh>
        ))}
      </group>

      {/* Dual Monitor Setup on Articulated VESA Arm + Top Webcam */}
      <group position={[0, 0.77, -0.26]}>
        {/* Clamp Base + Vertical Post */}
        <mesh position={[0, 0.015, -0.12]}>
          <boxGeometry args={[0.14, 0.03, 0.12]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.21, -0.14]} castShadow>
          <cylinderGeometry args={[0.026, 0.028, 0.4, 14]} />
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
        </mesh>
        {/* Articulated Horizontal VESA Arms */}
        <mesh position={[-0.14, 0.34, -0.06]} rotation={[0, -0.4, 0]} castShadow>
          <boxGeometry args={[0.26, 0.032, 0.032]} />
          <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0.22, 0.34, -0.04]} rotation={[0, 0.35, 0]} castShadow>
          <boxGeometry args={[0.38, 0.032, 0.032]} />
          <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} />
        </mesh>

        {/* Main Code / Reasoning Screen + Top Webcam */}
        <group position={[-0.22, 0.35, 0.03]} rotation={[0, 0.1, 0]}>
          <RoundedBox args={[0.8, 0.47, 0.035]} radius={0.015} castShadow>
            <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.4} />
          </RoundedBox>
          <mesh position={[0, 0, 0.02]}>
            <planeGeometry args={[0.74, 0.41]} />
            <meshBasicMaterial
              map={primaryTex}
              toneMapped={false}
              transparent={!isActive && isDark}
              opacity={!isActive && isDark ? 0.58 : 1}
            />
          </mesh>
          {/* Monitor Power LED */}
          <mesh position={[0.32, -0.215, 0.02]}>
            <sphereGeometry args={[0.006, 8, 8]} />
            <meshStandardMaterial color={statusMeta.color} emissive={statusMeta.color} emissiveIntensity={1.5} />
          </mesh>
          {/* Top Clip-On Webcam */}
          <group position={[0, 0.25, 0.01]}>
            <RoundedBox args={[0.07, 0.026, 0.032]} radius={0.008}>
              <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.3} />
            </RoundedBox>
            <mesh position={[0, 0, 0.017]}>
              <cylinderGeometry args={[0.008, 0.008, 0.006, 12]} />
              <meshStandardMaterial color="#020617" emissive="#38bdf8" emissiveIntensity={isActive ? 1.2 : 0.2} />
            </mesh>
          </group>
        </group>

        {/* Secondary Live Metrics Screen */}
        <group position={[0.42, 0.35, 0.06]} rotation={[0, -0.22, 0]}>
          <RoundedBox args={[0.44, 0.47, 0.035]} radius={0.015} castShadow>
            <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.4} />
          </RoundedBox>
          <mesh position={[0, 0, 0.02]}>
            <planeGeometry args={[0.38, 0.41]} />
            <meshBasicMaterial map={secondaryTex} toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* Articulated Desk Lamp */}
      <group position={[0.76, 0.77, -0.22]}>
        <mesh position={[0, 0.015, 0]}>
          <cylinderGeometry args={[0.06, 0.065, 0.03, 14]} />
          <meshStandardMaterial color="#334155" metalness={0.7} />
        </mesh>
        <mesh position={[0, 0.18, 0]} rotation={[0.15, 0, 0.12]}>
          <cylinderGeometry args={[0.012, 0.012, 0.34, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.7} />
        </mesh>
        <mesh position={[-0.05, 0.34, 0.04]} rotation={[0, 0, 0.35]}>
          <boxGeometry args={[0.14, 0.025, 0.05]} />
          <meshStandardMaterial
            color="#e2e8f0"
            emissive={isDark ? '#fde68a' : '#ffffff'}
            emissiveIntensity={isDark ? 0.9 : 0.3}
          />
        </mesh>
      </group>

      {/* Large Extended Stitched Desk Mat */}
      <RoundedBox args={[0.96, 0.006, 0.37]} radius={0.003} position={[0.05, 0.772, 0.18]} receiveShadow>
        <meshStandardMaterial color={isDark ? '#0f172a' : '#334155'} roughness={0.92} />
      </RoundedBox>

      {/* Custom 65% Mechanical Keyboard + Wrist Rest + Coiled Cable */}
      <MechanicalKeyboard accentColor={statusMeta.color} isActive={isActive} isDark={isDark} />

      {/* Sculpted Wireless Pro Mouse + Charging Dock */}
      <group position={[0.28, 0.776, 0.17]}>
        <RoundedBox args={[0.066, 0.024, 0.112]} radius={0.011} position={[0, 0.012, 0]} castShadow>
          <meshStandardMaterial color={isDark ? '#1e293b' : '#475569'} roughness={0.35} metalness={0.2} />
        </RoundedBox>
        {/* Scroll Wheel with Status Glow */}
        <mesh position={[0, 0.023, -0.026]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.008, 0.008, 0.01, 12]} />
          <meshStandardMaterial
            color={statusMeta.color}
            emissive={statusMeta.color}
            emissiveIntensity={isActive ? 1.2 : 0.3}
          />
        </mesh>
        {/* Magnetic Charging Dock Puck behind Mouse */}
        <mesh position={[0.02, 0.006, -0.11]}>
          <cylinderGeometry args={[0.024, 0.028, 0.012, 14]} />
          <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>

      {/* Studio Headset Stand + Over-Ear Headphones */}
      <group position={[-0.74, 0.77, -0.04]} rotation={[0, 0.35, 0]}>
        <mesh position={[0, 0.008, 0]}>
          <cylinderGeometry args={[0.06, 0.065, 0.016, 16]} />
          <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.125, 0]}>
          <cylinderGeometry args={[0.009, 0.009, 0.23, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.8} />
        </mesh>
        {/* Headphones Arch + Earcups */}
        <mesh position={[0, 0.21, 0]} rotation={[0, 0, 0]}>
          <torusGeometry args={[0.058, 0.011, 8, 18, Math.PI]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
        {[-0.058, 0.058].map((hx, hi) => (
          <mesh key={hi} position={[hx, 0.195, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.032, 0.032, 0.024, 14]} />
            <meshStandardMaterial
              color="#1e293b"
              emissive={statusMeta.color}
              emissiveIntensity={0.25}
              roughness={0.55}
            />
          </mesh>
        ))}
      </group>

      {/* Ceramic Coffee Mug with Ear Handle & Dark Coffee Surface */}
      <group position={[-0.65, 0.77, 0.2]}>
        <mesh position={[0, 0.048, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.036, 0.095, 16]} />
          <meshStandardMaterial color={isDark ? '#e2e8f0' : '#0284c7'} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.092, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 0.006, 14]} />
          <meshStandardMaterial color="#3b1d0f" roughness={0.2} />
        </mesh>
        <mesh position={[-0.04, 0.05, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.02, 0.0055, 8, 12, Math.PI]} />
          <meshStandardMaterial color={isDark ? '#e2e8f0' : '#0284c7'} roughness={0.35} />
        </mesh>
      </group>

      {/* Pocket Notebook & Metallic Stylus Pen */}
      <group position={[0.64, 0.774, 0.18]} rotation={[0, -0.18, 0]}>
        <RoundedBox args={[0.14, 0.012, 0.19]} radius={0.003} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.75} />
        </RoundedBox>
        <mesh position={[0.085, 0.009, 0]} rotation={[Math.PI / 2, 0, 0.08]}>
          <cylinderGeometry args={[0.005, 0.005, 0.14, 8]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
        </mesh>
      </group>

      {/* Desk & Project Label */}
      <SceneText
        position={[0.62, 0.78, 0.39]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.072}
        color={isDark ? '#94a3b8' : '#475569'}
        anchorX="center"
        anchorY="middle"
      >
        {placement.deskLabel}
      </SceneText>
      {agent.project_name && (
        <SceneText
          position={[-0.45, 0.78, 0.39]}
          rotation={[-Math.PI / 2, 0, 0]}
          fontSize={0.068}
          color={agent.project_color || '#38bdf8'}
          anchorX="center"
          anchorY="middle"
        >
          {agent.project_name.slice(0, 16)}
        </SceneText>
      )}

      {/* Detailed Ergonomic Chair with 5-Star Base, Casters, Armrests & Headrest */}
      <group position={[0, 0, 0.72]}>
        {/* 5 Radial Wheel Spokes + Casters */}
        {[0, 1, 2, 3, 4].map((ci) => {
          const ang = (ci * Math.PI * 2) / 5;
          return (
            <group key={ci} rotation={[0, ang, 0]}>
              <mesh position={[0, 0.06, 0.15]} rotation={[0.12, 0, 0]}>
                <boxGeometry args={[0.032, 0.022, 0.3]} />
                <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0.024, 0.28]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.024, 0.024, 0.022, 10]} />
                <meshStandardMaterial color="#0f172a" roughness={0.6} />
              </mesh>
            </group>
          );
        })}
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.032, 0.036, 0.36, 12]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.25} />
        </mesh>
        {/* Seat Cushion */}
        <RoundedBox args={[0.5, 0.075, 0.46]} radius={0.03} position={[0, 0.44, 0]} castShadow>
          <meshStandardMaterial color="#0f172a" roughness={0.75} />
        </RoundedBox>
        {/* Padded Left & Right Armrests */}
        {[-0.27, 0.27].map((ax, ai) => (
          <group key={ai} position={[ax, 0.56, 0.02]}>
            <mesh position={[0, -0.06, 0]}>
              <boxGeometry args={[0.025, 0.13, 0.03]} />
              <meshStandardMaterial color="#475569" metalness={0.7} />
            </mesh>
            <RoundedBox args={[0.055, 0.025, 0.22]} radius={0.008} position={[0, 0.015, -0.02]} castShadow>
              <meshStandardMaterial color="#1e293b" roughness={0.65} />
            </RoundedBox>
          </group>
        ))}
        {/* Contoured Backrest + Headrest */}
        <RoundedBox
          args={[0.46, 0.56, 0.065]}
          radius={0.03}
          position={[0, 0.75, 0.22]}
          rotation={[0.08, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color="#1e293b" roughness={0.7} />
        </RoundedBox>
        <RoundedBox
          args={[0.26, 0.12, 0.06]}
          radius={0.028}
          position={[0, 1.1, 0.24]}
          rotation={[0.14, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color="#0f172a" roughness={0.7} />
        </RoundedBox>
        <mesh position={[0, 0.76, 0.255]} rotation={[0.08, 0, 0]}>
          <boxGeometry args={[0.28, 0.038, 0.01]} />
          <meshStandardMaterial
            color={statusMeta.color}
            emissive={statusMeta.color}
            emissiveIntensity={0.65}
          />
        </mesh>
      </group>
    </group>
  );
});
