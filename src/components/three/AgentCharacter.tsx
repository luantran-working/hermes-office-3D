import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { AgentNode } from '../../types/hermes';
import { Language } from '../../utils/i18n';
import { DeskPlacement, getChannelPalette, getStatusMeta } from '../../utils/labLayout';

interface AgentCharacterProps {
  agent: AgentNode;
  placement: DeskPlacement;
  selected: boolean;
  showBubble: boolean;
  lang: Language;
  onSelect: (id: string) => void;
}

export function AgentCharacter({
  agent,
  placement,
  selected,
  showBubble,
  lang,
  onSelect,
}: AgentCharacterProps) {
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftUpperRef = useRef<THREE.Group>(null);
  const rightUpperRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const thinkingOrbitRef = useRef<THREE.Group>(null);

  const palette = getChannelPalette(agent.channel);
  const statusMeta = getStatusMeta(agent.status, lang);
  const seed = agent.id.charCodeAt(0) + agent.id.charCodeAt(agent.id.length - 1);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + seed * 0.37;

    if (torsoRef.current) {
      // Negative rotation around +X tilts +Y (upper body) forward toward -Z (desk)
      const lean =
        agent.status === 'tool_use' || agent.status === 'working'
          ? -0.11
          : agent.status === 'thinking'
            ? -0.05
            : 0.02;
      torsoRef.current.rotation.x = THREE.MathUtils.lerp(
        torsoRef.current.rotation.x,
        lean + Math.sin(t * 2.1) * 0.018,
        0.1
      );
      torsoRef.current.position.y = 0.72 + Math.sin(t * 2.2) * 0.01;
    }

    if (headRef.current) {
      if (agent.status === 'tool_use' || agent.status === 'working') {
        headRef.current.rotation.y = Math.sin(t * 2.4) * 0.22;
        headRef.current.rotation.x = -0.06 + Math.sin(t * 4.5) * 0.03;
        headRef.current.rotation.z = 0;
      } else if (agent.status === 'thinking') {
        headRef.current.rotation.z = Math.sin(t * 1.1) * 0.12;
        headRef.current.rotation.x = 0.04 + Math.sin(t * 1.8) * 0.04;
        headRef.current.rotation.y = Math.sin(t * 0.8) * 0.12;
      } else {
        headRef.current.rotation.y = Math.sin(t * 0.6) * 0.08;
        headRef.current.rotation.x = 0.01;
        headRef.current.rotation.z = 0;
      }
    }

    // Positive rotation.x swings downward (-Y) limbs FORWARD toward -Z (keyboard)
    if (
      leftUpperRef.current &&
      rightUpperRef.current &&
      leftForearmRef.current &&
      rightForearmRef.current
    ) {
      if (agent.status === 'tool_use' || agent.status === 'working') {
        leftUpperRef.current.rotation.x = 0.56;
        rightUpperRef.current.rotation.x = 0.56;
        // Positive Z on left arm (x < 0) & negative Z on right arm (x > 0) angles hands inward to keyboard
        leftUpperRef.current.rotation.z = 0.12;
        rightUpperRef.current.rotation.z = -0.12;

        leftForearmRef.current.rotation.x = 1.4 + Math.sin(t * 18) * 0.17;
        rightForearmRef.current.rotation.x = 1.4 + Math.cos(t * 18) * 0.17;
      } else if (agent.status === 'thinking') {
        // Left arm resting forward on desk, right hand raised toward chin
        leftUpperRef.current.rotation.x = 0.44;
        leftUpperRef.current.rotation.z = 0.08;
        leftForearmRef.current.rotation.x = 1.05;

        rightUpperRef.current.rotation.x = 0.86;
        rightUpperRef.current.rotation.z = -0.22;
        rightForearmRef.current.rotation.x = 1.85 + Math.sin(t * 2.0) * 0.06;
      } else {
        // Relaxed resting pose on armrests / lap
        leftUpperRef.current.rotation.x = 0.25 + Math.sin(t * 1.4) * 0.02;
        rightUpperRef.current.rotation.x = 0.25 - Math.sin(t * 1.4) * 0.02;
        leftUpperRef.current.rotation.z = 0.04;
        rightUpperRef.current.rotation.z = -0.04;

        leftForearmRef.current.rotation.x = 0.88;
        rightForearmRef.current.rotation.x = 0.88;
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
            <RoundedBox args={[0.12, 0.12, 0.34]} radius={0.04} position={[0, 0, 0.04]} castShadow>
              <meshStandardMaterial color="#0f172a" roughness={0.75} />
            </RoundedBox>
            <RoundedBox args={[0.1, 0.36, 0.1]} radius={0.03} position={[0, -0.2, -0.12]} castShadow>
              <meshStandardMaterial color="#1e293b" roughness={0.75} />
            </RoundedBox>
            <RoundedBox args={[0.11, 0.07, 0.18]} radius={0.025} position={[0, -0.4, -0.15]} castShadow>
              <meshStandardMaterial color="#334155" roughness={0.5} />
            </RoundedBox>
          </group>
        ))}

        {/* Articulated Torso + Two-Segment Arms + Head */}
        <group ref={torsoRef} position={[0, 0.72, 0]}>
          <RoundedBox args={[0.42, 0.48, 0.25]} radius={0.07} castShadow>
            <meshStandardMaterial color={palette.suit} roughness={0.55} metalness={0.15} />
          </RoundedBox>

          <RoundedBox args={[0.3, 0.08, 0.26]} radius={0.03} position={[0, 0.22, 0]}>
            <meshStandardMaterial color={palette.trim} roughness={0.4} />
          </RoundedBox>

          <mesh position={[-0.1, 0.08, -0.13]}>
            <boxGeometry args={[0.09, 0.04, 0.015]} />
            <meshStandardMaterial
              color={statusMeta.color}
              emissive={statusMeta.color}
              emissiveIntensity={isActive ? 1.5 : 0.4}
            />
          </mesh>

          {/* Left Arm (Upper Arm + Elbow + Forearm + Hand) */}
          <group ref={leftUpperRef} position={[-0.25, 0.16, -0.02]}>
            <RoundedBox args={[0.1, 0.24, 0.1]} radius={0.04} position={[0, -0.11, 0]} castShadow>
              <meshStandardMaterial color={palette.suit} roughness={0.55} />
            </RoundedBox>
            <group ref={leftForearmRef} position={[0, -0.22, 0]}>
              <RoundedBox args={[0.085, 0.32, 0.085]} radius={0.035} position={[0, -0.15, 0]} castShadow>
                <meshStandardMaterial color={palette.trim} roughness={0.45} />
              </RoundedBox>
              <mesh position={[0, -0.32, 0]} castShadow>
                <sphereGeometry args={[0.052, 12, 12]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
              </mesh>
            </group>
          </group>

          {/* Right Arm (Upper Arm + Elbow + Forearm + Hand) */}
          <group ref={rightUpperRef} position={[0.25, 0.16, -0.02]}>
            <RoundedBox args={[0.1, 0.24, 0.1]} radius={0.04} position={[0, -0.11, 0]} castShadow>
              <meshStandardMaterial color={palette.suit} roughness={0.55} />
            </RoundedBox>
            <group ref={rightForearmRef} position={[0, -0.22, 0]}>
              <RoundedBox args={[0.085, 0.32, 0.085]} radius={0.035} position={[0, -0.15, 0]} castShadow>
                <meshStandardMaterial color={palette.trim} roughness={0.45} />
              </RoundedBox>
              <mesh position={[0, -0.32, 0]} castShadow>
                <sphereGeometry args={[0.052, 12, 12]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
              </mesh>
            </group>
          </group>

          {/* Head & Expressive Visor */}
          <group ref={headRef} position={[0, 0.42, -0.02]}>
            <RoundedBox args={[0.32, 0.3, 0.3]} radius={0.09} castShadow>
              <meshStandardMaterial color="#e2e8f0" roughness={0.35} metalness={0.2} />
            </RoundedBox>

            <RoundedBox args={[0.25, 0.14, 0.04]} radius={0.03} position={[0, 0.01, -0.145]}>
              <meshStandardMaterial color="#020617" roughness={0.15} metalness={0.8} />
            </RoundedBox>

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

            {[-0.17, 0.17].map((hx, hi) => (
              <mesh key={hi} position={[hx, 0.0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.065, 0.065, 0.04, 14]} />
                <meshStandardMaterial color={palette.trim} metalness={0.5} roughness={0.35} />
              </mesh>
            ))}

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
