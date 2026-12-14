import { memo, MutableRefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { BubbleSprite } from './BubbleSprite';
import { sharedBox, sharedMaterial } from './sharedThree';
import {
  badgeGeo,
  eyeGeoFlat,
  eyeGeoTall,
  getCharMaterial,
  getPaletteGeos,
  getShinGeo,
  haloGeo,
  thighGeo,
  tipGeo,
  upperArmGeo,
} from './charStatic';
import { AgentNode } from '../../types/hermes';
import { getTranslations, Language } from '../../utils/i18n';
import {
  DeskPlacement,
  getChannelPalette,
  getStatusMeta,
} from '../../utils/labLayout';
import { shouldShowBubble } from '../../utils/cameraSettings';
import type { BubbleDensitySetting } from '../../utils/settingsStorage';

interface AgentCharacterProps {
  agent: AgentNode;
  placement: DeskPlacement;
  parentPlacement?: DeskPlacement | null;
  selected: boolean;
  showBubble: boolean;
  /** Settings → bubbleDensity: how chatty the automatic bubbles are. */
  bubbleDensity?: BubbleDensitySetting;
  lang: Language;
  restroomOccupiedRef?: MutableRefObject<boolean>;
  livePositionsRef?: MutableRefObject<Map<string, THREE.Vector3>>;
  onBreakEvent?: (kind: 'coffee' | 'restroom', agent: AgentNode) => void;
  onSelect: (id: string) => void;
  onDoubleClick?: (id: string) => void;
}

const COFFEE_SPOT = new THREE.Vector3(7.1, 0, -4.45);
const COFFEE_FACING_ROT = -0.52;

const RESTROOM_SPOT = new THREE.Vector3(-8.22, 0, -5.05);
const RESTROOM_FACING_ROT = Math.PI / 2; // Face -X toward vanity sink & mirror

// Reusable curve targets — no per-frame allocation (t_24ffbd06)
const _curvePos = new THREE.Vector3();
const _curveTan = new THREE.Vector3();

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

function dedupeCurvePoints(points: THREE.Vector3[]): THREE.CatmullRomCurve3 {
  const deduped: THREE.Vector3[] = [];
  for (const p of points) {
    if (deduped.length === 0 || deduped[deduped.length - 1].distanceTo(p) > 0.25) {
      deduped.push(p);
    }
  }
  return new THREE.CatmullRomCurve3(deduped, false, 'catmullrom', 0.25);
}

/**
 * Shared obstacle-free corridor router from any workstation seat along the row lane
 * and central aisle up to the open front hall, then onto destination waypoints.
 */
function buildDeskCorridorCurve(
  seatWorld: THREE.Vector3,
  placement: DeskPlacement,
  frontWaypoints: THREE.Vector3[]
): THREE.CatmullRomCurve3 {
  const [px, , pz] = placement.position;
  const isLeft = placement.wing === 'left';
  const isOuter = Math.abs(px) > 5.0;

  const stepOutX = isOuter ? (isLeft ? -5.05 : 5.05) : isLeft ? -1.85 : 1.85;
  const stepOut = new THREE.Vector3(stepOutX, 0, seatWorld.z);
  const corridorZ = pz + 1.55;
  const aisleX = isLeft ? -0.65 : 0.65;

  const points: THREE.Vector3[] = [seatWorld.clone(), stepOut];
  if (isOuter) {
    points.push(new THREE.Vector3(stepOutX, 0, corridorZ));
  }
  points.push(new THREE.Vector3(aisleX, 0, corridorZ));
  if (corridorZ > -2.5) {
    points.push(new THREE.Vector3(aisleX, 0, -3.25));
  }
  for (const wp of frontWaypoints) {
    points.push(wp);
  }
  return dedupeCurvePoints(points);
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
  return dedupeCurvePoints(points);
}

export const AgentCharacter = memo(function AgentCharacter({
  agent,
  placement,
  selected,
  showBubble,
  bubbleDensity = 'medium',
  lang,
  restroomOccupiedRef,
  livePositionsRef,
  onBreakEvent,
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

  const [breakActivity, setBreakActivity] = useState<'none' | 'coffee' | 'restroom'>('none');
  const breakActivityRef = useRef<'none' | 'coffee' | 'restroom'>('none');

  const tr = getTranslations(lang);
  const palette = getChannelPalette(agent.channel);
  const statusMeta = getStatusMeta(agent.status, lang);
  // Merged sub-assemblies share one vertex-color material + cached geometries
  // per suit|trim palette — no per-agent material/geometry allocation.
  const trimColor = agent.project_color || palette.trim;
  const palGeos = useMemo(
    () => getPaletteGeos(palette.suit, trimColor),
    [palette.suit, trimColor]
  );
  const charMat = getCharMaterial();
  const seed =
    agent.id.charCodeAt(0) +
    agent.id.charCodeAt(Math.max(0, agent.id.length - 1)) * 7;

  // Unique slot index per workstation so at most 1 agent uses Coffee & 1 uses Restroom
  const deskSlotIdx = useMemo(() => {
    const digits = Number.parseInt(placement.deskLabel.replace(/\D/g, ''), 10);
    return Number.isFinite(digits) && digits > 0 ? digits - 1 : seed % 12;
  }, [placement.deskLabel, seed]);

  const seatWorld = useMemo(() => {
    const localSeat = new THREE.Vector3(0, 0, 0.68);
    localSeat.applyAxisAngle(new THREE.Vector3(0, 1, 0), placement.rotationY);
    return localSeat.add(new THREE.Vector3(...placement.position));
  }, [placement]);

  const coffeeCurve = useMemo(
    () =>
      buildDeskCorridorCurve(seatWorld, placement, [
        new THREE.Vector3(2.2, 0, -3.25),
        new THREE.Vector3(5.6, 0, -3.35),
        COFFEE_SPOT.clone(),
      ]),
    [seatWorld, placement]
  );

  const restroomCurve = useMemo(
    () =>
      buildDeskCorridorCurve(seatWorld, placement, [
        new THREE.Vector3(-2.4, 0, -3.25),
        new THREE.Vector3(-6.8, 0, -3.85),
        new THREE.Vector3(-7.15, 0, -4.95),
        RESTROOM_SPOT.clone(),
      ]),
    [seatWorld, placement]
  );

  const arrivalCurve = useMemo(
    () => buildArrivalCurve(seatWorld, placement),
    [seatWorld, placement]
  );

  const currentPos = useRef(seatWorld.clone());
  const currentRotY = useRef(placement.rotationY);
  const standBlend = useRef(0);
  const walkBlend = useRef(0);
  const coffeeProgress = useRef(0);
  const restroomProgress = useRef(0);
  const wasOccupyingRestroom = useRef(false);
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

  useEffect(() => {
    const livePositions = livePositionsRef?.current;
    return () => {
      if (wasOccupyingRestroom.current && restroomOccupiedRef) {
        restroomOccupiedRef.current = false;
      }
      livePositions?.delete(agent.id);
    };
  }, [restroomOccupiedRef, livePositionsRef, agent.id]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const isIdle = agent.status === 'idle';
    // Early-return for seated idle agents: glide toward seat, skip sway/typing math.
    // (No hard snap — the seat can legitimately change when the room reshuffles.)
    if (
      isIdle &&
      !selected &&
      arrivalProgress.current >= 1 &&
      coffeeProgress.current < 0.02 &&
      restroomProgress.current < 0.02
    ) {
      const step = Math.min(1, delta * 7);
      currentPos.current.lerp(seatWorld, step);
      if (currentPos.current.distanceToSquared(seatWorld) < 0.000001) {
        currentPos.current.copy(seatWorld);
      }
      currentRotY.current = lerpAngle(currentRotY.current, placement.rotationY, step);
      if (rootRef.current) {
        rootRef.current.position.copy(currentPos.current);
        rootRef.current.rotation.y = currentRotY.current;
      }
      if (livePositionsRef) {
        let vec = livePositionsRef.current.get(agent.id);
        if (!vec) {
          vec = new THREE.Vector3();
          livePositionsRef.current.set(agent.id, vec);
        }
        vec.copy(currentPos.current);
      }
      return;
    }
    const elapsed = clock.getElapsedTime();
    const t = elapsed + seed * 0.37;
    const isThinking = agent.status === 'thinking';
    const isToolUse = agent.status === 'tool_use';
    const isWorking = agent.status === 'working';

    let desiredPos = seatWorld;
    let desiredRot = placement.rotationY;
    let atCoffeeBar = false;
    let atRestroom = false;
    let walkingAlongPath = false;

    if (arrivalProgress.current < 1) {
      arrivalProgress.current = Math.min(1, arrivalProgress.current + delta * 0.22);
      const u = smoothstep(0, 1, arrivalProgress.current);
      arrivalCurve.getPointAt(u, _curvePos);
      arrivalCurve.getTangentAt(u, _curveTan);
      desiredPos = _curvePos;
      desiredRot = Math.atan2(-_curveTan.x, -_curveTan.z);
      walkingAlongPath = arrivalProgress.current < 0.96;
    } else {
      let wantCoffee = false;
      let wantRestroom = false;

      if (agent.status === 'idle' && !selected) {
        const cyclePeriod = 36;
        const slotCount = 10;
        const cycleIdx = Math.floor(elapsed / cyclePeriod);
        const phase = elapsed % cyclePeriod;
        const coffeeSlot = cycleIdx % slotCount;
        const wcSlot = (cycleIdx + 5) % slotCount;

        if (deskSlotIdx % slotCount === coffeeSlot && phase >= 3 && phase < 22) {
          wantCoffee = true;
        } else if (deskSlotIdx % slotCount === wcSlot && phase >= 5 && phase < 24) {
          wantRestroom = true;
        }
      }

      // Ensure agent finishes returning from one destination before walking to another
      const allowCoffee = wantCoffee && restroomProgress.current < 0.02;
      const allowRestroom = wantRestroom && coffeeProgress.current < 0.02;

      const targetCoffee = allowCoffee ? 1 : 0;
      const cRate = allowCoffee ? 0.14 : 0.24;
      if (Math.abs(coffeeProgress.current - targetCoffee) > 0.002) {
        coffeeProgress.current =
          coffeeProgress.current < targetCoffee
            ? Math.min(1, coffeeProgress.current + delta * cRate)
            : Math.max(0, coffeeProgress.current - delta * cRate);
      } else {
        coffeeProgress.current = targetCoffee;
      }

      const targetWc = allowRestroom ? 1 : 0;
      const wRate = allowRestroom ? 0.15 : 0.25;
      if (Math.abs(restroomProgress.current - targetWc) > 0.002) {
        restroomProgress.current =
          restroomProgress.current < targetWc
            ? Math.min(1, restroomProgress.current + delta * wRate)
            : Math.max(0, restroomProgress.current - delta * wRate);
      } else {
        restroomProgress.current = targetWc;
      }

      if (restroomProgress.current > 0.005) {
        const u = smoothstep(0, 1, restroomProgress.current);
        restroomCurve.getPointAt(u, _curvePos);
        desiredPos = _curvePos;
        if (restroomProgress.current > 0.02 && restroomProgress.current < 0.98) {
          restroomCurve.getTangentAt(u, _curveTan);
          const dirSign = targetWc > restroomProgress.current ? 1 : -1;
          desiredRot = Math.atan2(-_curveTan.x * dirSign, -_curveTan.z * dirSign);
          walkingAlongPath = true;
        } else if (restroomProgress.current >= 0.98) {
          atRestroom = true;
          desiredRot = RESTROOM_FACING_ROT;
        }
      } else if (coffeeProgress.current > 0.005) {
        const u = smoothstep(0, 1, coffeeProgress.current);
        coffeeCurve.getPointAt(u, _curvePos);
        desiredPos = _curvePos;
        if (coffeeProgress.current > 0.02 && coffeeProgress.current < 0.98) {
          coffeeCurve.getTangentAt(u, _curveTan);
          const dirSign = targetCoffee > coffeeProgress.current ? 1 : -1;
          desiredRot = Math.atan2(-_curveTan.x * dirSign, -_curveTan.z * dirSign);
          walkingAlongPath = true;
        } else if (coffeeProgress.current >= 0.98) {
          atCoffeeBar = true;
          desiredRot = COFFEE_FACING_ROT;
        }
      } else {
        desiredRot = placement.rotationY;
      }
    }

    // Update restroom occupancy indicator ref without triggering React re-renders every frame
    const nowInWc = restroomProgress.current > 0.85;
    if (nowInWc !== wasOccupyingRestroom.current) {
      wasOccupyingRestroom.current = nowInWc;
      if (restroomOccupiedRef) {
        restroomOccupiedRef.current = nowInWc;
      }
    }

    // Update bubble activity label only when transitioning between desk / coffee / wc
    const nextActivity: 'none' | 'coffee' | 'restroom' =
      restroomProgress.current > 0.04
        ? 'restroom'
        : coffeeProgress.current > 0.04
          ? 'coffee'
          : 'none';
    if (nextActivity !== breakActivityRef.current) {
      breakActivityRef.current = nextActivity;
      setBreakActivity(nextActivity);
      if (nextActivity === 'coffee' || nextActivity === 'restroom') {
        onBreakEvent?.(nextActivity, agent);
      }
    }

    currentPos.current.lerp(desiredPos, Math.min(1, delta * 12));
    const frameSpeed = currentPos.current.distanceTo(lastStepPos.current) / Math.max(delta, 0.001);
    lastStepPos.current.copy(currentPos.current);

    const isMoving = walkingAlongPath || frameSpeed > 0.15;
    currentRotY.current = lerpAngle(currentRotY.current, desiredRot, Math.min(1, delta * 7.5));

    if (rootRef.current) {
      rootRef.current.position.copy(currentPos.current);
      rootRef.current.rotation.y = currentRotY.current;
    }
    if (livePositionsRef) {
      let vec = livePositionsRef.current.get(agent.id);
      if (!vec) {
        vec = new THREE.Vector3();
        livePositionsRef.current.set(agent.id, vec);
      }
      vec.copy(currentPos.current);
    }

    const targetStand = isMoving || atCoffeeBar || atRestroom ? 1 : 0;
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
      const targetLean = THREE.MathUtils.lerp(seatedLean, wb * -0.05 + (atRestroom ? -0.08 : 0), sb);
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
      } else if (atRestroom) {
        hx = -0.08;
        hy = Math.sin(t * 1.5) * 0.12;
      }
      const hStep = Math.min(1, delta * 7);
      headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, hy, hStep);
      headRef.current.rotation.x = THREE.MathUtils.lerp(headRef.current.rotation.x, hx, hStep);
      headRef.current.rotation.z = THREE.MathUtils.lerp(headRef.current.rotation.z, hz, hStep);
    }

    // Smoothly blend arm poses across walking, coffee, restroom sink hand-wash, typing, and thinking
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
      } else if (atRestroom) {
        // Washing hands at sink faucet
        luX = 0.52;
        ruX = 0.52;
        luZ = -0.14;
        ruZ = 0.14;
        lfX = 1.18 + Math.sin(t * 7.5) * 0.15;
        rfX = 1.18 + Math.cos(t * 7.5) * 0.15;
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
  const bubbleStatusText =
    breakActivity === 'coffee'
      ? tr.actionCoffeeBreak
      : breakActivity === 'restroom'
        ? tr.actionRestroomBreak
        : agent.current_tool || statusMeta.label;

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
        <mesh geometry={thighGeo()} material={charMat} position={[0, 0, 0.04]} castShadow />
        <group ref={leftShinRef} position={[0, -0.2, -0.14]}>
          <mesh geometry={getShinGeo()} material={charMat} castShadow />
        </group>
      </group>

      <group ref={rightLegRef} position={[0.12, 0.44, -0.14]}>
        <mesh geometry={thighGeo()} material={charMat} position={[0, 0, 0.04]} castShadow />
        <group ref={rightShinRef} position={[0, -0.2, -0.14]}>
          <mesh geometry={getShinGeo()} material={charMat} castShadow />
        </group>
      </group>

      {/* Articulated Torso + Two-Segment Arms + Head */}
      <group ref={torsoRef} position={[0, 0.72, 0]}>
        <mesh geometry={palGeos.torso} material={charMat} castShadow />

        <mesh position={[-0.1, 0.08, -0.13]} geometry={badgeGeo()}
          material={sharedMaterial({
            color: statusMeta.color,
            emissive: statusMeta.color,
            emissiveIntensity: isActive ? 1.5 : 0.4,
          })} />

        {/* Left Arm */}
        <group ref={leftUpperRef} position={[-0.25, 0.16, -0.02]}>
          <mesh geometry={upperArmGeo()} material={charMat} position={[0, -0.11, 0]} castShadow />
          <group ref={leftForearmRef} position={[0, -0.22, 0]}>
            <mesh geometry={palGeos.forearm} material={charMat} castShadow />
          </group>
        </group>

        {/* Right Arm */}
        <group ref={rightUpperRef} position={[0.25, 0.16, -0.02]}>
          <mesh geometry={upperArmGeo()} material={charMat} position={[0, -0.11, 0]} castShadow />
          <group ref={rightForearmRef} position={[0, -0.22, 0]}>
            <mesh geometry={palGeos.forearm} material={charMat} castShadow />
          </group>
        </group>

        {/* Head & Expressive Visor */}
        <group ref={headRef} position={[0, 0.42, -0.02]}>
          <mesh geometry={palGeos.head} material={charMat} castShadow />

          {[-0.06, 0.06].map((ex, ei) => (
            <mesh key={ei} position={[ex, 0.015, -0.168]}
              geometry={isThinking ? eyeGeoFlat() : eyeGeoTall()}
              material={sharedMaterial({
                color: statusMeta.color,
                emissive: statusMeta.color,
                emissiveIntensity: isActive ? 1.8 : 0.6,
              })} />
          ))}

          {/* Holo-AR Visor Shield when Thinking */}
          {isThinking && (
            <mesh geometry={sharedBox(0.29, 0.1, 0.04)} position={[0, 0.02, -0.175]}
              material={sharedMaterial({
                color: '#38bdf8',
                emissive: '#0ea5e9',
                emissiveIntensity: 1.2,
                transparent: true,
                opacity: 0.48,
              })} />
          )}

          {/* Error Hardhat / Warning Strobe Beacon atop Head */}
          {agent.has_error && (
            <mesh position={[0, 0.19, 0]}>
              <coneGeometry args={[0.075, 0.13, 12]} />
              <meshStandardMaterial
                color="#ef4444"
                emissive="#dc2626"
                emissiveIntensity={1.6}
              />
            </mesh>
          )}

          <mesh position={[0.1, 0.27, 0.04]} geometry={tipGeo()}
            material={sharedMaterial({
              color: statusMeta.color,
              emissive: statusMeta.color,
              emissiveIntensity: isActive ? 1.8 : 0.3,
            })} />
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
                geometry={haloGeo()}
                material={sharedMaterial({
                  color: statusMeta.color,
                  emissive: statusMeta.color,
                  emissiveIntensity: 1.9,
                })}
              />
            );
          })}
        </group>
      )}

      {/* Activity bubble: always-mounted canvas sprite toggled via `visible`
          (no unmount/remount on status change — only the texture swaps);
          the DOM <Html> overlay exists only for the single selected agent */}
      <BubbleSprite
        title={agent.name}
        sub={
          breakActivity === 'restroom'
            ? lang === 'vi'
              ? 'Rửa tay & thư giãn...'
              : 'Quick washroom break...'
            : breakActivity === 'coffee'
              ? lang === 'vi'
                ? 'Nạp cà phê năng lượng...'
                : 'Grabbing fresh espresso...'
              : agent.current_thought || bubbleStatusText
        }
        accent={breakActivity !== 'none' ? '#10b981' : statusMeta.color}
        visible={
          !selected &&
          shouldShowBubble(
            bubbleDensity,
            {
              active: isActive,
              hasError: agent.has_error,
              hasThought: Boolean(agent.current_thought),
              onBreak: breakActivity !== 'none',
            },
            showBubble
          )
        }
      />
      {selected && (
        <Html
          position={[0, 1.88, 0]}
          center
          distanceFactor={12}
          zIndexRange={[10, 0]}
        >
          <div
            className="bubble-3d"
            style={{
              borderColor:
                breakActivity !== 'none'
                  ? '#10b981'
                  : selected
                    ? '#38bdf8'
                    : statusMeta.color,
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
                  background:
                    breakActivity !== 'none'
                      ? 'rgba(16, 185, 129, 0.18)'
                      : statusMeta.badgeBg,
                  color: breakActivity !== 'none' ? '#10b981' : statusMeta.color,
                  flexShrink: 0,
                }}
              >
                {bubbleStatusText}
              </span>
            </div>
            <div className="bubble-3d-sub">
              {breakActivity === 'restroom'
                ? lang === 'vi'
                  ? 'Rửa tay & thư giãn...'
                  : 'Quick washroom break...'
                : breakActivity === 'coffee'
                  ? lang === 'vi'
                    ? 'Nạp cà phê năng lượng...'
                    : 'Grabbing fresh espresso...'
                  : agent.current_thought}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
});
