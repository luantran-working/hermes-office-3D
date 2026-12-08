import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { AgentNode } from '../../types/hermes';
import { Language } from '../../utils/i18n';
import {
  DeskPlacement,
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

const COFFEE_SPOT = new THREE.Vector3(7.1, 0, -4.45);
const COFFEE_FACING_ROT = -0.52;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Builds an obstacle-free corridor path from any workstation seat to the central aisle
 * (z = -3.25) and on to the coffee bar, avoiding every desk, chair, and server rack.
 */
function buildDeskToCoffeeCurve(
  seatWorld: THREE.Vector3,
  placement: DeskPlacement
): THREE.CatmullRomCurve3 {
  const [px, , pz] = placement.position;
  const isLeft = placement.wing === 'left';
  const isOuter = Math.abs(px) > 5.0;

  // Step sideways out of the chair into the open column lane
  const stepOutX = isOuter ? (isLeft ? -5.05 : 5.05) : isLeft ? -1.85 : 1.85;
  const stepOut = new THREE.Vector3(stepOutX, 0, seatWorld.z);

  // Open horizontal row corridor behind/between desk rows
  const corridorZ = pz + 1.55;
  const aisleX = isLeft ? -0.65 : 0.65;

  const points: THREE.Vector3[] = [seatWorld.clone(), stepOut];

  if (isOuter) {
    points.push(new THREE.Vector3(stepOutX, 0, corridorZ));
  }
  points.push(new THREE.Vector3(aisleX, 0, corridorZ));
  // Travel along central aisle up to the open front-hall lane (z = -3.25)
  if (corridorZ > -2.5) {
    points.push(new THREE.Vector3(aisleX, 0, -3.25));
  }
  points.push(new THREE.Vector3(2.2, 0, -3.25));
  points.push(new THREE.Vector3(5.6, 0, -3.35));
  points.push(COFFEE_SPOT.clone());

  // Deduplicate very close consecutive points so CatmullRom tangents stay stable
  const deduped: THREE.Vector3[] = [];
  for (const p of points) {
    if (deduped.length === 0 || deduped[deduped.length - 1].distanceTo(p) > 0.25) {
      deduped.push(p);
    }
  }
  return new THREE.CatmullRomCurve3(deduped, false, 'catmullrom', 0.25);
}

/**
 * Builds an obstacle-free arrival path from the Gateway Core front lane to the agent's seat.
 */
function buildArrivalCurve(
  seatWorld: THREE.Vector3,
  placement: DeskPlacement
): THREE.CatmullRomCurve3 {
  const [px, , pz] = placement.position;
  const isLeft = placement.wing === 'left';
  const isOuter = Math.abs(px) > 5.0;
  const aisleX = isLeft ? -0.55 : 0.55;
  const corridorZ = pz + 1.55;
  const stepOutX = isOuter ? (isLeft ? -5.05 : 5.05) : isLeft ? -1.85 : 1.85;

  const points: THREE.Vector3[] = [
    new THREE.Vector3(0, 0, -3.25),
    new THREE.Vector3(aisleX, 0, -3.25),
    new THREE.Vector3(aisleX, 0, corridorZ),
  ];
  if (isOuter) {
    points.push(new THREE.Vector3(stepOutX, 0, corridorZ));
  }
  points.push(new THREE.Vector3(stepOutX, 0, seatWorld.z));
  points.push(seatWorld.clone());

  const deduped: THREE.Vector3[] = [];
  for (const p of points) {
    if (deduped.length === 0 || deduped[deduped.length - 1].distanceTo(p) > 0.25) {
      deduped.push(p);
    }
  }
  return new THREE.CatmullRomCurve3(deduped, false, 'catmullrom', 0.25);
}

export function AgentCharacter({
  agent,
  placement,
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

  const seatWorld = useMemo(() => {
    const localSeat = new THREE.Vector3(0, 0, 0.68);
    localSeat.applyAxisAngle(new THREE.Vector3(0, 1, 0), placement.rotationY);
    return localSeat.add(new THREE.Vector3(...placement.position));
  }, [placement]);

  const coffeeCurve = useMemo(
    () => buildDeskToCoffeeCurve(seatWorld, placement),
    [seatWorld, placement]
  );

  const arrivalCurve = useMemo(
    () => buildArrivalCurve(seatWorld, placement),
    [seatWorld, placement]
  );

  const currentPos = useRef(seatWorld.clone());
  const currentRotY = useRef(placement.rotationY);
  const standBlend = useRef(0); // 0 = seated, 1 = standing/walking
  const walkBlend = useRef(0); // 0 = still, 1 = active leg stride
  const coffeeProgress = useRef(0); // 0 = at desk, 1 = at coffee bar
  const arrivalProgress = useRef(
    Date.now() / 1000 - agent.started_at < 20 ? 0 : 1
  );
  const lastStepPos = useRef(seatWorld.clone());

  useEffect(() => {
    if (arrivalProgress.current === 0) {
      const start = arrivalCurve.getPointAt(0);
      currentPos.current.copy(start);
      lastStepPos.current.copy(start);
    }
  }, [arrivalCurve]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime() + seed * 0.37;
    const isThinking = agent.status === 'thinking';
    const isToolUse = agent.status === 'tool_use';
    const isWorking = agent.status === 'working';

    let desiredPos = seatWorld;
    let desiredRot = placement.rotationY;
    let atCoffeeBar = false;
    let walkingAlongPath = false;

    if (arrivalProgress.current < 1) {
      arrivalProgress.current = Math.min(1, arrivalProgress.current + delta * 0.22);
      const u = smoothstep(0, 1, arrivalProgress.current);
      desiredPos = arrivalCurve.getPointAt(u);
      const tan = arrivalCurve.getTangentAt(u);
      desiredRot = Math.atan2(-tan.x, -tan.z);
      walkingAlongPath = arrivalProgress.current < 0.96;
    } else {
      // Coffee break target: 1 idle agent at a time visits coffee bar
      let wantCoffee = false;
      if (agent.status === 'idle' && !selected) {
        const cyclePeriod = 34;
        const slot = Math.floor(clock.getElapsedTime() / cyclePeriod) % 6;
        if (seed % 6 === slot) {
          const phase = clock.getElapsedTime() % cyclePeriod;
          if (phase >= 3 && phase < 23) {
            wantCoffee = true;
          }
        }
      }

      const targetCoffee = wantCoffee ? 1 : 0;
      const rate = wantCoffee ? 0.14 : 0.22; // walk back slightly faster if work starts
      if (Math.abs(coffeeProgress.current - targetCoffee) > 0.002) {
        if (coffeeProgress.current < targetCoffee) {
          coffeeProgress.current = Math.min(1, coffeeProgress.current + delta * rate);
        } else {
          coffeeProgress.current = Math.max(0, coffeeProgress.current - delta * rate);
        }
      } else {
        coffeeProgress.current = targetCoffee;
      }

      const u = smoothstep(0, 1, coffeeProgress.current);
      desiredPos = coffeeCurve.getPointAt(u);

      if (coffeeProgress.current > 0.02 && coffeeProgress.current < 0.98) {
        const tan = coffeeCurve.getTangentAt(u);
        const dirSign = targetCoffee > coffeeProgress.current ? 1 : -1;
        desiredRot = Math.atan2(-tan.x * dirSign, -tan.z * dirSign);
        walkingAlongPath = true;
      } else if (coffeeProgress.current >= 0.98) {
        atCoffeeBar = true;
        desiredRot = COFFEE_FACING_ROT;
      } else {
        desiredRot = placement.rotationY;
      }
    }

    // Smoothly track desired position and compute actual speed for stride blending
    currentPos.current.lerp(desiredPos, Math.min(1, delta * 12));
    const frameSpeed = currentPos.current.distanceTo(lastStepPos.current) / Math.max(delta, 0.001);
    lastStepPos.current.copy(currentPos.current);

    const isMoving = walkingAlongPath || frameSpeed > 0.15;
    currentRotY.current = lerpAngle(currentRotY.current, desiredRot, Math.min(1, delta * 7.5));

    if (rootRef.current) {
      rootRef.current.position.copy(currentPos.current);
      rootRef.current.rotation.y = currentRotY.current;
    }

    // Smoothly blend standing vs seated and walking stride amplitude
    const targetStand = isMoving || atCoffeeBar ? 1 : 0;
    const targetWalk = isMoving ? 1 : 0;
    standBlend.current = THREE.MathUtils.lerp(standBlend.current, targetStand, Math.min(1, delta * 7));
    walkBlend.current = THREE.MathUtils.lerp(walkBlend.current, targetWalk, Math.min(1, delta * 8));

    const sb = standBlend.current;
    const wb = walkBlend.current;

    if (leftLegRef.current && rightLegRef.current && leftShinRef.current && rightShinRef.current) {
      const stride = Math.sin(t * 8.5) * 0.44 * wb;
      leftLegRef.current.position.set(-0.12, 0.44, THREE.MathUtils.lerp(-0.14, 0, sb));
      rightLegRef.current.position.set(0.12, 0.44, THREE.MathUtils.lerp(-0.14, 0, sb));
      leftLegRef.current.rotation.x = stride;
      rightLegRef.current.rotation.x = -stride;

      const shinZ = THREE.MathUtils.lerp(-0.14, 0, sb);
      const shinY = THREE.MathUtils.lerp(-0.2, -0.22, sb);
      leftShinRef.current.position.set(0, shinY, shinZ);
      rightShinRef.current.position.set(0, shinY, shinZ);
    }

    if (torsoRef.current) {
      const seatedY = 0.72 + Math.sin(t * 2.2) * 0.008;
      const standingY = 0.88 + Math.abs(Math.sin(t * 8.5)) * 0.025 * wb;
      torsoRef.current.position.y = THREE.MathUtils.lerp(seatedY, standingY, sb);

      const seatedLean = isToolUse || isWorking ? -0.11 : isThinking ? -0.05 : 0.02;
      const targetLean = THREE.MathUtils.lerp(seatedLean, wb * -0.05, sb);
      torsoRef.current.rotation.x = THREE.MathUtils.lerp(
        torsoRef.current.rotation.x,
        targetLean,
        Math.min(1, delta * 8)
      );
    }

    if (headRef.current) {
      let hy = Math.sin(t * 0.8) * 0.12;
      let hx = 0.01;
      let hz = 0;
      if (sb < 0.25 && (isToolUse || isWorking)) {
        hy = Math.sin(t * 2.4) * 0.22;
        hx = -0.06 + Math.sin(t * 4.5) * 0.03;
      } else if (sb < 0.25 && isThinking) {
        hz = Math.sin(t * 1.1) * 0.12;
        hx = 0.04 + Math.sin(t * 1.8) * 0.04;
      }
      const hStep = Math.min(1, delta * 7);
      headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, hy, hStep);
      headRef.current.rotation.x = THREE.MathUtils.lerp(headRef.current.rotation.x, hx, hStep);
      headRef.current.rotation.z = THREE.MathUtils.lerp(headRef.current.rotation.z, hz, hStep);
    }

    // Smoothly blend arm poses (no sudden snaps!)
    if (
      leftUpperRef.current &&
      rightUpperRef.current &&
      leftForearmRef.current &&
      rightForearmRef.current
    ) {
      let luX = 0.25;
      let ruX = 0.25;
      let luZ = 0.04;
      let ruZ = -0.04;
      let lfX = 0.88;
      let rfX = 0.88;

      if (wb > 0.35) {
        const swing = Math.sin(t * 8.5) * 0.42 * wb;
        luX = -swing;
        ruX = swing;
        luZ = 0.05;
        ruZ = -0.05;
        lfX = 0.3;
        rfX = 0.3;
      } else if (atCoffeeBar) {
        luX = 0.1;
        luZ = 0.05;
        lfX = 0.3;
        ruX = 0.55;
        ruZ = -0.1;
        rfX = 1.45 + Math.sin(t * 2.2) * 0.14;
      } else if (isToolUse || isWorking) {
        luX = 0.56;
        ruX = 0.56;
        luZ = 0.12;
        ruZ = -0.12;
        lfX = 1.4 + Math.sin(t * 18) * 0.17;
        rfX = 1.4 + Math.cos(t * 18) * 0.17;
      } else if (isThinking) {
        luX = 0.44;
        luZ = 0.08;
        lfX = 1.05;
        ruX = 0.86;
        ruZ = -0.22;
        rfX = 1.85 + Math.sin(t * 2.0) * 0.06;
      }

      const armBlend = Math.min(1, delta * 10);
      leftUpperRef.current.rotation.x = THREE.MathUtils.lerp(leftUpperRef.current.rotation.x, luX, armBlend);
      rightUpperRef.current.rotation.x = THREE.MathUtils.lerp(rightUpperRef.current.rotation.x, ruX, armBlend);
      leftUpperRef.current.rotation.z = THREE.MathUtils.lerp(leftUpperRef.current.rotation.z, luZ, armBlend);
      rightUpperRef.current.rotation.z = THREE.MathUtils.lerp(rightUpperRef.current.rotation.z, ruZ, armBlend);
      leftForearmRef.current.rotation.x = THREE.MathUtils.lerp(leftForearmRef.current.rotation.x, lfX, armBlend);
      rightForearmRef.current.rotation.x = THREE.MathUtils.lerp(rightForearmRef.current.rotation.x, rfX, armBlend);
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
