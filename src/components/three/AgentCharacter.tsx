import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { AgentNode } from '../../types/hermes';
import { Language } from '../../utils/i18n';
import {
  DeskPlacement,
  GATEWAY_CORE_POS,
  getChannelPalette,
  getStatusMeta,
} from '../../utils/labLayout';

interface AgentCharacterProps {
  agent: AgentNode;
  placement: DeskPlacement;
  parentPlacement?: DeskPlacement | null;
  selected: boolean;
  showBubble: boolean;
  lang: Language;
  onSelect: (id: string) => void;
  onDoubleClick?: (id: string) => void;
}

const COFFEE_SPOT = new THREE.Vector3(7.1, 0, -4.5);

export function AgentCharacter({
  agent,
  placement,
  parentPlacement,
  selected,
  showBubble,
  lang,
  onSelect,
  onDoubleClick,
}: AgentCharacterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftUpperRef = useRef<THREE.Group>(null);
  const rightUpperRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftShinRef = useRef<THREE.Group>(null);
  const rightShinRef = useRef<THREE.Group>(null);
  const thinkingOrbitRef = useRef<THREE.Group>(null);

  const palette = getChannelPalette(agent.channel);
  const statusMeta = getStatusMeta(agent.status, lang);
  const seed =
    agent.id.charCodeAt(0) +
    agent.id.charCodeAt(Math.max(0, agent.id.length - 1)) * 7;

  // World position of the chair seat
  const seatWorld = useMemo(() => {
    const localSeat = new THREE.Vector3(0, 0, 0.68);
    localSeat.applyAxisAngle(new THREE.Vector3(0, 1, 0), placement.rotationY);
    return localSeat.add(new THREE.Vector3(...placement.position));
  }, [placement]);

  // Arrival start point if spawned recently
  const arrivalStart = useMemo(() => {
    if (parentPlacement) {
      return new THREE.Vector3(
        parentPlacement.position[0],
        0,
        parentPlacement.position[2] + 0.6
      );
    }
    return new THREE.Vector3(GATEWAY_CORE_POS[0], 0, GATEWAY_CORE_POS[2] + 1.8);
  }, [parentPlacement]);

  const currentPos = useRef(seatWorld.clone());
  const currentRotY = useRef(placement.rotationY);
  const arrivalProgress = useRef(
    Date.now() / 1000 - agent.started_at < 20 ? 0 : 1
  );

  useEffect(() => {
    if (arrivalProgress.current === 0) {
      currentPos.current.copy(arrivalStart);
    }
  }, [arrivalStart]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime() + seed * 0.37;
    const isThinking = agent.status === 'thinking';
    const isToolUse = agent.status === 'tool_use';
    const isWorking = agent.status === 'working';

    // 1. Determine target world position (Arrival Walk -> Coffee Break -> Seated Desk)
    let targetPos = seatWorld;
    let targetRot = placement.rotationY;
    let atCoffeeBar = false;

    if (arrivalProgress.current < 1) {
      arrivalProgress.current = Math.min(1, arrivalProgress.current + delta * 0.28);
      const ease = 1 - Math.pow(1 - arrivalProgress.current, 2);
      targetPos = arrivalStart.clone().lerp(seatWorld, ease);
    } else if (agent.status === 'idle' && !selected) {
      // Deterministic coffee break: only 1-2 idle agents visit coffee bar at a time
      const slot = Math.floor(clock.getElapsedTime() / 28) % 6;
      if (seed % 6 === slot) {
        const sub = clock.getElapsedTime() % 28;
        if (sub >= 4 && sub < 10) {
          // Walk out to coffee bar
          const p = (sub - 4) / 6;
          targetPos = seatWorld.clone().lerp(COFFEE_SPOT, p);
        } else if (sub >= 10 && sub < 17) {
          // Stand & sip coffee at counter
          targetPos = COFFEE_SPOT;
          targetRot = -0.35;
          atCoffeeBar = true;
        } else if (sub >= 17 && sub < 23) {
          // Walk back to desk
          const p = (sub - 17) / 6;
          targetPos = COFFEE_SPOT.clone().lerp(seatWorld, p);
        }
      }
    }

    const moveVec = targetPos.clone().sub(currentPos.current);
    const dist = moveVec.length();
    const isWalking = dist > 0.06;

    if (isWalking) {
      const step = Math.min(dist, delta * 2.4);
      currentPos.current.addScaledVector(moveVec.normalize(), step);
      // Character faces -Z locally when seated, so walking heading uses atan2(-dx, -dz)
      const desiredHeading = Math.atan2(-moveVec.x, -moveVec.z);
      let diff = desiredHeading - currentRotY.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      currentRotY.current += diff * Math.min(1, delta * 8);
    } else {
      currentPos.current.lerp(targetPos, Math.min(1, delta * 8));
      let diff = targetRot - currentRotY.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      currentRotY.current += diff * Math.min(1, delta * 7);
    }

    if (rootRef.current) {
      rootRef.current.position.copy(currentPos.current);
      rootRef.current.rotation.y = currentRotY.current;
    }

    // 2. Legs & Torso height (Walking/Standing vs Seated)
    const standing = isWalking || atCoffeeBar;
    if (leftLegRef.current && rightLegRef.current && leftShinRef.current && rightShinRef.current) {
      if (isWalking) {
        const stride = Math.sin(t * 9.5) * 0.48;
        leftLegRef.current.position.set(-0.12, 0.44, 0);
        rightLegRef.current.position.set(0.12, 0.44, 0);
        leftLegRef.current.rotation.x = stride;
        rightLegRef.current.rotation.x = -stride;
        leftShinRef.current.position.set(0, -0.22, 0);
        rightShinRef.current.position.set(0, -0.22, 0);
      } else if (atCoffeeBar) {
        leftLegRef.current.position.set(-0.12, 0.44, 0);
        rightLegRef.current.position.set(0.12, 0.44, 0);
        leftLegRef.current.rotation.x = 0;
        rightLegRef.current.rotation.x = 0;
        leftShinRef.current.position.set(0, -0.22, 0);
        rightShinRef.current.position.set(0, -0.22, 0);
      } else {
        // Seated posture
        leftLegRef.current.position.set(-0.12, 0.44, -0.14);
        rightLegRef.current.position.set(0.12, 0.44, -0.14);
        leftLegRef.current.rotation.x = 0;
        rightLegRef.current.rotation.x = 0;
        leftShinRef.current.position.set(0, -0.2, -0.14);
        rightShinRef.current.position.set(0, -0.2, -0.14);
      }
    }

    if (torsoRef.current) {
      if (standing) {
        const bob = isWalking ? Math.abs(Math.sin(t * 9.5)) * 0.035 : Math.sin(t * 2.0) * 0.01;
        torsoRef.current.position.y = THREE.MathUtils.lerp(torsoRef.current.position.y, 0.88 + bob, 0.16);
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, isWalking ? -0.06 : 0, 0.14);
      } else {
        const lean = isToolUse || isWorking ? -0.11 : isThinking ? -0.05 : 0.02;
        torsoRef.current.rotation.x = THREE.MathUtils.lerp(
          torsoRef.current.rotation.x,
          lean + Math.sin(t * 2.1) * 0.018,
          0.12
        );
        torsoRef.current.position.y = THREE.MathUtils.lerp(
          torsoRef.current.position.y,
          0.72 + Math.sin(t * 2.2) * 0.01,
          0.16
        );
      }
    }

    if (headRef.current) {
      if (!standing && (isToolUse || isWorking)) {
        headRef.current.rotation.y = Math.sin(t * 2.4) * 0.22;
        headRef.current.rotation.x = -0.06 + Math.sin(t * 4.5) * 0.03;
        headRef.current.rotation.z = 0;
      } else if (!standing && isThinking) {
        headRef.current.rotation.z = Math.sin(t * 1.1) * 0.12;
        headRef.current.rotation.x = 0.04 + Math.sin(t * 1.8) * 0.04;
        headRef.current.rotation.y = Math.sin(t * 0.8) * 0.12;
      } else {
        headRef.current.rotation.y = Math.sin(t * 0.9) * 0.18;
        headRef.current.rotation.x = 0.01;
        headRef.current.rotation.z = 0;
      }
    }

    // 3. Arms kinematics (Walking swing vs Forward typing vs Chin thinking)
    if (
      leftUpperRef.current &&
      rightUpperRef.current &&
      leftForearmRef.current &&
      rightForearmRef.current
    ) {
      if (isWalking) {
        const swing = Math.sin(t * 9.5) * 0.45;
        leftUpperRef.current.rotation.x = -swing;
        rightUpperRef.current.rotation.x = swing;
        leftUpperRef.current.rotation.z = 0.05;
        rightUpperRef.current.rotation.z = -0.05;
        leftForearmRef.current.rotation.x = 0.35;
        rightForearmRef.current.rotation.x = 0.35;
      } else if (atCoffeeBar) {
        leftUpperRef.current.rotation.x = 0.1;
        leftUpperRef.current.rotation.z = 0.05;
        leftForearmRef.current.rotation.x = 0.3;
        rightUpperRef.current.rotation.x = 0.55;
        rightUpperRef.current.rotation.z = -0.1;
        rightForearmRef.current.rotation.x = 1.45 + Math.sin(t * 2.2) * 0.15;
      } else if (isToolUse || isWorking) {
        leftUpperRef.current.rotation.x = 0.56;
        rightUpperRef.current.rotation.x = 0.56;
        leftUpperRef.current.rotation.z = 0.12;
        rightUpperRef.current.rotation.z = -0.12;
        leftForearmRef.current.rotation.x = 1.4 + Math.sin(t * 18) * 0.17;
        rightForearmRef.current.rotation.x = 1.4 + Math.cos(t * 18) * 0.17;
      } else if (isThinking) {
        leftUpperRef.current.rotation.x = 0.44;
        leftUpperRef.current.rotation.z = 0.08;
        leftForearmRef.current.rotation.x = 1.05;
        rightUpperRef.current.rotation.x = 0.86;
        rightUpperRef.current.rotation.z = -0.22;
        rightForearmRef.current.rotation.x = 1.85 + Math.sin(t * 2.0) * 0.06;
      } else {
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
      ref={rootRef}
      position={[seatWorld.x, seatWorld.y, seatWorld.z]}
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
      {/* Left & Right Legs */}
      <group ref={leftLegRef} position={[-0.12, 0.44, -0.14]}>
        <RoundedBox args={[0.12, 0.12, 0.3]} radius={0.04} position={[0, 0, 0.04]} castShadow>
          <meshStandardMaterial color="#0f172a" roughness={0.75} />
        </RoundedBox>
        <group ref={leftShinRef} position={[0, -0.2, -0.14]}>
          <RoundedBox args={[0.1, 0.36, 0.1]} radius={0.03} castShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.75} />
          </RoundedBox>
          <RoundedBox args={[0.11, 0.07, 0.18]} radius={0.025} position={[0, -0.2, -0.03]} castShadow>
            <meshStandardMaterial color="#334155" roughness={0.5} />
          </RoundedBox>
        </group>
      </group>

      <group ref={rightLegRef} position={[0.12, 0.44, -0.14]}>
        <RoundedBox args={[0.12, 0.12, 0.3]} radius={0.04} position={[0, 0, 0.04]} castShadow>
          <meshStandardMaterial color="#0f172a" roughness={0.75} />
        </RoundedBox>
        <group ref={rightShinRef} position={[0, -0.2, -0.14]}>
          <RoundedBox args={[0.1, 0.36, 0.1]} radius={0.03} castShadow>
            <meshStandardMaterial color="#1e293b" roughness={0.75} />
          </RoundedBox>
          <RoundedBox args={[0.11, 0.07, 0.18]} radius={0.025} position={[0, -0.2, -0.03]} castShadow>
            <meshStandardMaterial color="#334155" roughness={0.5} />
          </RoundedBox>
        </group>
      </group>

      {/* Articulated Torso + Two-Segment Arms + Head */}
      <group ref={torsoRef} position={[0, 0.72, 0]}>
        <RoundedBox args={[0.42, 0.48, 0.25]} radius={0.07} castShadow>
          <meshStandardMaterial color={palette.suit} roughness={0.55} metalness={0.15} />
        </RoundedBox>

        <RoundedBox args={[0.3, 0.08, 0.26]} radius={0.03} position={[0, 0.22, 0]}>
          <meshStandardMaterial
            color={agent.project_color || palette.trim}
            roughness={0.4}
          />
        </RoundedBox>

        <mesh position={[-0.1, 0.08, -0.13]}>
          <boxGeometry args={[0.09, 0.04, 0.015]} />
          <meshStandardMaterial
            color={statusMeta.color}
            emissive={statusMeta.color}
            emissiveIntensity={isActive ? 1.5 : 0.4}
          />
        </mesh>

        {/* Left Arm */}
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

        {/* Right Arm */}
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
  );
}
