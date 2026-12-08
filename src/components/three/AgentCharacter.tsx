import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { AgentNode } from '../../types/hermes';
import { DeskPlacement, getChannelPalette, getStatusMeta } from '../../utils/labLayout';

interface AgentCharacterProps {
  agent: AgentNode;
  placement: DeskPlacement;
  selected: boolean;
  showBubble: boolean;
  onSelect: (id: string) => void;
}

export function AgentCharacter({
  agent,
  placement,
  selected,
  showBubble,
  onSelect,
}: AgentCharacterProps) {
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const thinkingOrbitRef = useRef<THREE.Group>(null);

  const palette = getChannelPalette(agent.channel);
  const statusMeta = getStatusMeta(agent.status);
  const seed = agent.id.charCodeAt(0) + agent.id.charCodeAt(agent.id.length - 1);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + seed * 0.37;

    if (torsoRef.current) {
      // Subtle breathing & lean forward when working
      const lean =
        agent.status === 'tool_use' || agent.status === 'working'
          ? -0.1
          : agent.status === 'thinking'
            ? -0.04
            : 0.03;
      torsoRef.current.rotation.x = THREE.MathUtils.lerp(
        torsoRef.current.rotation.x,
        lean + Math.sin(t * 2.1) * 0.02,
        0.1
      );
      torsoRef.current.position.y = 0.72 + Math.sin(t * 2.2) * 0.012;
    }

    if (headRef.current) {
      if (agent.status === 'tool_use' || agent.status === 'working') {
        // Scanning between left & right monitors
        headRef.current.rotation.y = Math.sin(t * 2.4) * 0.22;
        headRef.current.rotation.x = 0.08 + Math.sin(t * 4.5) * 0.03;
        headRef.current.rotation.z = 0;
      } else if (agent.status === 'thinking') {
        // Thoughtful head tilt & slow nod
        headRef.current.rotation.z = Math.sin(t * 1.1) * 0.14;
        headRef.current.rotation.x = -0.06 + Math.sin(t * 1.8) * 0.05;
        headRef.current.rotation.y = Math.sin(t * 0.8) * 0.12;
      } else {
        headRef.current.rotation.y = Math.sin(t * 0.6) * 0.08;
        headRef.current.rotation.x = 0.02;
        headRef.current.rotation.z = 0;
      }
    }

    if (leftArmRef.current && rightArmRef.current) {
      if (agent.status === 'tool_use' || agent.status === 'working') {
        // Rapid alternating typing motion over keyboard
        leftArmRef.current.rotation.x = -0.95 + Math.sin(t * 16) * 0.14;
        rightArmRef.current.rotation.x = -0.95 + Math.cos(t * 16) * 0.14;
        leftArmRef.current.rotation.z = 0.08;
        rightArmRef.current.rotation.z = -0.08;
      } else if (agent.status === 'thinking') {
        // Right hand raised near chin, left resting on desk
        leftArmRef.current.rotation.x = -0.65;
        leftArmRef.current.rotation.z = 0.1;
        rightArmRef.current.rotation.x = -1.55 + Math.sin(t * 2.0) * 0.05;
        rightArmRef.current.rotation.z = 0.32;
      } else {
        // Relaxed resting pose
        leftArmRef.current.rotation.x = -0.35 + Math.sin(t * 1.4) * 0.03;
        rightArmRef.current.rotation.x = -0.35 - Math.sin(t * 1.4) * 0.03;
        leftArmRef.current.rotation.z = 0.12;
        rightArmRef.current.rotation.z = -0.12;
      }
    }

    if (thinkingOrbitRef.current) {
      thinkingOrbitRef.current.rotation.y = t * 2.5;
      thinkingOrbitRef.current.position.y = 1.62 + Math.sin(t * 2.5) * 0.03;
    }
  });

  const isThinking = agent.status === 'thinking';
  const isToolUse = agent.status === 'tool_use';
  const isActive = isThinking || isToolUse || agent.status === 'working';

  return (
    <group
      position={placement.position}
      rotation={[0, placement.rotationY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(agent.id);
      }}
    >
      {/* Seated at chair position (z = 0.68 facing -Z toward desk & monitors) */}
      <group position={[0, 0, 0.68]}>
        {/* Lower Legs & Shoes */}
        {[-0.12, 0.12].map((lx, idx) => (
          <group key={idx} position={[lx, 0.44, -0.18]}>
            {/* Thigh */}
            <RoundedBox args={[0.12, 0.12, 0.34]} radius={0.04} position={[0, 0, 0.04]} castShadow>
              <meshStandardMaterial color="#0f172a" roughness={0.75} />
            </RoundedBox>
            {/* Shin */}
            <RoundedBox args={[0.1, 0.36, 0.1]} radius={0.03} position={[0, -0.2, -0.12]} castShadow>
              <meshStandardMaterial color="#1e293b" roughness={0.75} />
            </RoundedBox>
            {/* Shoe */}
            <RoundedBox args={[0.11, 0.07, 0.18]} radius={0.025} position={[0, -0.4, -0.15]} castShadow>
              <meshStandardMaterial color="#334155" roughness={0.5} />
            </RoundedBox>
          </group>
        ))}

        {/* Articulated Torso + Arms + Head */}
        <group ref={torsoRef} position={[0, 0.72, 0]}>
          {/* Lab Jacket / Hoodie Torso */}
          <RoundedBox args={[0.42, 0.48, 0.25]} radius={0.07} castShadow>
            <meshStandardMaterial color={palette.suit} roughness={0.55} metalness={0.15} />
          </RoundedBox>

          {/* Collar / Trim */}
          <RoundedBox args={[0.3, 0.08, 0.26]} radius={0.03} position={[0, 0.22, 0]}>
            <meshStandardMaterial color={palette.trim} roughness={0.4} />
          </RoundedBox>

          {/* Chest Status Badge */}
          <mesh position={[-0.1, 0.08, -0.13]}>
            <boxGeometry args={[0.09, 0.04, 0.015]} />
            <meshStandardMaterial
              color={statusMeta.color}
              emissive={statusMeta.color}
              emissiveIntensity={isActive ? 1.5 : 0.4}
            />
          </mesh>

          {/* Left Arm */}
          <group ref={leftArmRef} position={[-0.25, 0.16, -0.02]}>
            <RoundedBox args={[0.1, 0.34, 0.1]} radius={0.04} position={[0, -0.14, 0]} castShadow>
              <meshStandardMaterial color={palette.suit} roughness={0.55} />
            </RoundedBox>
            <mesh position={[0, -0.32, 0]} castShadow>
              <sphereGeometry args={[0.055, 12, 12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
            </mesh>
          </group>

          {/* Right Arm */}
          <group ref={rightArmRef} position={[0.25, 0.16, -0.02]}>
            <RoundedBox args={[0.1, 0.34, 0.1]} radius={0.04} position={[0, -0.14, 0]} castShadow>
              <meshStandardMaterial color={palette.suit} roughness={0.55} />
            </RoundedBox>
            <mesh position={[0, -0.32, 0]} castShadow>
              <sphereGeometry args={[0.055, 12, 12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
            </mesh>
          </group>

          {/* Head & Expressive Visor */}
          <group ref={headRef} position={[0, 0.42, -0.02]}>
            <RoundedBox args={[0.32, 0.3, 0.3]} radius={0.09} castShadow>
              <meshStandardMaterial color="#e2e8f0" roughness={0.35} metalness={0.2} />
            </RoundedBox>

            {/* Dark Face Visor (facing -Z toward monitor) */}
            <RoundedBox args={[0.25, 0.14, 0.04]} radius={0.03} position={[0, 0.01, -0.145]}>
              <meshStandardMaterial color="#020617" roughness={0.15} metalness={0.8} />
            </RoundedBox>

            {/* Glowing Eyes inside Visor */}
            {[-0.06, 0.06].map((ex, ei) => (
              <mesh key={ei} position={[ex, 0.015, -0.168]}>
                <boxGeometry args={[0.045, isThinking ? 0.024 : 0.042, 0.01]} />
                <meshStandardMaterial
                  color={statusMeta.color}
                  emissive={statusMeta.color}
                  emissiveIntensity={isActive ? 1.8 : 0.6}
                />
              </mesh>
            ))}

            {/* Headset / Ear Cups + Mic */}
            {[-0.17, 0.17].map((hx, hi) => (
              <mesh key={hi} position={[hx, 0.0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.065, 0.065, 0.04, 14]} />
                <meshStandardMaterial color={palette.trim} metalness={0.5} roughness={0.35} />
              </mesh>
            ))}

            {/* Antenna / Signal Beacon on top */}
            <mesh position={[0.1, 0.2, 0.04]}>
              <cylinderGeometry args={[0.012, 0.015, 0.12, 8]} />
              <meshStandardMaterial color="#64748b" metalness={0.8} />
            </mesh>
            <mesh position={[0.1, 0.27, 0.04]}>
              <sphereGeometry args={[0.028, 12, 12]} />
              <meshStandardMaterial
                color={statusMeta.color}
                emissive={statusMeta.color}
                emissiveIntensity={isActive ? 1.8 : 0.3}
              />
            </mesh>
          </group>
        </group>

        {/* Orbiting Thinking / Tool Halo */}
        {(isThinking || isToolUse) && (
          <group ref={thinkingOrbitRef} position={[0, 1.62, 0]}>
            {[0, 1, 2].map((idx) => {
              const angle = (idx * Math.PI * 2) / 3;
              return (
                <mesh
                  key={idx}
                  position={[Math.cos(angle) * 0.28, 0, Math.sin(angle) * 0.28]}
                >
                  <sphereGeometry args={[0.036, 12, 12]} />
                  <meshStandardMaterial
                    color={statusMeta.color}
                    emissive={statusMeta.color}
                    emissiveIntensity={1.9}
                  />
                </mesh>
              );
            })}
          </group>
        )}

        {/* Floating 3D Speech / Activity Bubble */}
        {(showBubble || selected || isActive) && (
          <Html
            position={[0, 1.88, 0]}
            center
            distanceFactor={12}
            zIndexRange={[10, 0]}
          >
            <div
              className="bubble-3d"
              style={{
                borderColor: selected ? '#38bdf8' : statusMeta.color,
              }}
            >
              <div className="bubble-3d-header">
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {agent.name}
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: '9px',
                    padding: '1px 5px',
                    borderRadius: '999px',
                    background: statusMeta.badgeBg,
                    color: statusMeta.color,
                    flexShrink: 0,
                  }}
                >
                  {agent.current_tool || statusMeta.label}
                </span>
              </div>
              <div className="bubble-3d-sub">{agent.current_thought}</div>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}
