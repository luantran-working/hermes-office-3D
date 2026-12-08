import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox, Text } from '@react-three/drei';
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

export function WorkstationDesk({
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

      {/* Front LED Status Strip */}
      <mesh position={[0, 0.74, -0.472]}>
        <boxGeometry args={[1.62, 0.022, 0.015]} />
        <meshStandardMaterial
          color={statusMeta.color}
          emissive={statusMeta.color}
          emissiveIntensity={isActive ? 1.4 : 0.4}
        />
      </mesh>

      {/* Desk Legs */}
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

      {/* Dual Monitor Setup with Live Code & Telemetry Textures */}
      <group position={[0, 0.77, -0.24]}>
        <mesh position={[0, 0.14, -0.05]} castShadow>
          <boxGeometry args={[0.08, 0.28, 0.06]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.01, -0.02]}>
          <boxGeometry args={[0.36, 0.02, 0.2]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
        </mesh>

        {/* Main Code / Reasoning Screen */}
        <group position={[-0.22, 0.35, 0.02]} rotation={[0, 0.1, 0]}>
          <RoundedBox args={[0.8, 0.47, 0.035]} radius={0.015} castShadow>
            <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.4} />
          </RoundedBox>
          <mesh position={[0, 0, 0.02]}>
            <planeGeometry args={[0.74, 0.41]} />
            <meshBasicMaterial map={primaryTex} toneMapped={false} />
          </mesh>
        </group>

        {/* Secondary Live Metrics Screen */}
        <group position={[0.42, 0.35, 0.05]} rotation={[0, -0.22, 0]}>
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

      {/* Keyboard + Mousepad + Mouse */}
      <mesh position={[-0.08, 0.775, 0.16]} castShadow>
        <boxGeometry args={[0.46, 0.018, 0.16]} />
        <meshStandardMaterial
          color="#0f172a"
          emissive={isActive ? statusMeta.color : '#1e293b'}
          emissiveIntensity={isActive ? 0.4 : 0.05}
        />
      </mesh>
      <mesh position={[0.28, 0.775, 0.16]} castShadow>
        <boxGeometry args={[0.07, 0.022, 0.11]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>

      {/* Coffee Mug */}
      <mesh position={[-0.68, 0.82, 0.12]} castShadow>
        <cylinderGeometry args={[0.042, 0.038, 0.1, 14]} />
        <meshStandardMaterial color={isDark ? '#e2e8f0' : '#0284c7'} roughness={0.4} />
      </mesh>

      {/* Desk & Project Label */}
      <Text
        position={[0.62, 0.78, 0.38]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.072}
        color={isDark ? '#94a3b8' : '#475569'}
        anchorX="center"
        anchorY="middle"
      >
        {placement.deskLabel}
      </Text>
      {agent.project_name && (
        <Text
          position={[-0.45, 0.78, 0.38]}
          rotation={[-Math.PI / 2, 0, 0]}
          fontSize={0.068}
          color={agent.project_color || '#38bdf8'}
          anchorX="center"
          anchorY="middle"
        >
          {agent.project_name.slice(0, 16)}
        </Text>
      )}

      {/* Ergonomic Swivel Chair */}
      <group position={[0, 0, 0.72]}>
        <mesh position={[0, 0.08, 0]}>
          <cylinderGeometry args={[0.28, 0.32, 0.04, 5]} />
          <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.26, 0]}>
          <cylinderGeometry args={[0.035, 0.04, 0.34, 12]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.25} />
        </mesh>
        <RoundedBox args={[0.5, 0.08, 0.46]} radius={0.03} position={[0, 0.44, 0]} castShadow>
          <meshStandardMaterial color="#0f172a" roughness={0.75} />
        </RoundedBox>
        <RoundedBox
          args={[0.46, 0.58, 0.07]}
          radius={0.03}
          position={[0, 0.76, 0.22]}
          rotation={[0.08, 0, 0]}
          castShadow
        >
          <meshStandardMaterial color="#1e293b" roughness={0.7} />
        </RoundedBox>
        <mesh position={[0, 0.76, 0.26]} rotation={[0.08, 0, 0]}>
          <boxGeometry args={[0.28, 0.04, 0.01]} />
          <meshStandardMaterial
            color={statusMeta.color}
            emissive={statusMeta.color}
            emissiveIntensity={0.65}
          />
        </mesh>
      </group>
    </group>
  );
}
