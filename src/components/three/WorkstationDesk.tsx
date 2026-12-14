import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AgentNode, ThemeMode } from '../../types/hermes';
import { Language } from '../../utils/i18n';
import { DeskPlacement, getStatusMeta } from '../../utils/labLayout';
import {
  drawAgentPrimaryScreen,
  drawAgentSecondaryScreen,
} from '../../utils/screenTextures';
import {
  sharedBox,
  sharedCylinder,
  sharedMaterial,
  sharedSphere,
  sharedVertexMaterial,
} from './sharedThree';
import { getDeskStatic, getEarcupGeo } from './deskStatic';

interface WorkstationDeskProps {
  agent: AgentNode;
  placement: DeskPlacement;
  selected: boolean;
  theme: ThemeMode;
  lang: Language;
  /** Settings → showMonitors: draw the dual-monitor setup on this desk. */
  showMonitors?: boolean;
  onSelect: (id: string) => void;
  onDoubleClick?: (id: string) => void;
}

// Module-scope label texture cache shared by all desks (bounded FIFO — the
// same project name across desks reuses one texture instead of one per desk).
const labelTexCache = new Map<string, THREE.CanvasTexture>();
function getLabelTex(text: string, color: string): THREE.CanvasTexture {
  const key = `${color}|${text}`;
  let t = labelTexCache.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 48;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 48);
    ctx.fillStyle = color;
    ctx.font = '700 30px Onest, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 18), 128, 26);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    labelTexCache.set(key, t);
    if (labelTexCache.size > 48) {
      const oldest = labelTexCache.keys().next().value!;
      labelTexCache.get(oldest)?.dispose();
      labelTexCache.delete(oldest);
    }
  } else {
    // Refresh LRU position.
    labelTexCache.delete(key);
    labelTexCache.set(key, t);
  }
  return t;
}

function DeskLabelPlate({
  text,
  color,
  position,
}: {
  text: string;
  color: string;
  position: [number, number, number];
}) {
  const tex = useMemo(() => getLabelTex(text, color), [text, color]);
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[0.42, 0.079]} />
      <meshBasicMaterial map={tex} transparent toneMapped={false} />
    </mesh>
  );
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
    if (!isActive) {
      pulseKeyRef.current.visible = false;
      return;
    }
    const t = clock.getElapsedTime();
    const idx = Math.floor(t * 9.5) % keyPositions.length;
    const kp = keyPositions[idx];
    pulseKeyRef.current.visible = true;
    pulseKeyRef.current.position.set(kp.x, 0.02, kp.z);
  });

  return (
    <group position={[-0.08, 0.778, 0.16]}>
      {/* Tilted CNC Keyboard Assembly (shell: wrist rest, alu frame,
          ESC/spacebar/cable are merged static; accents live) */}
      <group rotation={[0.075, 0, 0]}>
        {/* RGB Perimeter Diffuser Strip */}
        <mesh position={[0, -0.004, 0]} geometry={sharedBox(0.466, 0.005, 0.171)}
          material={sharedMaterial({
            color: accentColor,
            emissive: accentColor,
            emissiveIntensity: isActive ? 1.55 : 0.45,
          })} />

        {/* Illuminated Switch Plate beneath Keycaps */}
        <mesh position={[0, 0.011, 0]} geometry={sharedBox(0.435, 0.004, 0.145)}
          material={sharedMaterial({
            color: '#020617',
            emissive: accentColor,
            emissiveIntensity: isActive ? 0.95 : 0.28,
          })} />

        {/* Sculpted PBT Keycap Cluster (1 instanced draw call) */}
        <instancedMesh ref={keyMeshRef} args={[undefined, undefined, keyPositions.length]}
          geometry={sharedBox(0.023, 0.011, 0.023)}
          material={sharedMaterial({
            color: isDark ? '#0f172a' : '#e2e8f0',
            roughness: 0.45,
            metalness: 0.12,
          })} />

        {/* Accent Enter Keycap */}
        <mesh position={[0.18, 0.018, 0.006]} geometry={sharedBox(0.048, 0.013, 0.024)}
          material={sharedMaterial({
            color: accentColor,
            emissive: accentColor,
            emissiveIntensity: isActive ? 0.65 : 0.2,
            roughness: 0.35,
          })} />

        {/* Reactive Live Typing Key Flash */}
        <mesh ref={pulseKeyRef} visible={false} geometry={sharedBox(0.024, 0.012, 0.024)}
          material={sharedMaterial({ color: '#ffffff', emissive: accentColor, emissiveIntensity: 2.2 })} />
      </group>

      {/* Coiled Aviator Cable — accent segment only (shell merged static) */}
      <group position={[-0.14, 0.005, -0.105]}>
        <mesh rotation={[0, 0, Math.PI / 2]} geometry={sharedCylinder(0.01, 0.01, 0.11, 10)}
          material={sharedMaterial({ color: accentColor, metalness: 0.4, roughness: 0.45 })} />
      </group>
    </group>
  );
});

// Data-only hash (t_24ffbd06): NO tick — putting the animation step in the hash
// defeats its purpose (hash changes every step => redraw every step).
// Streaming steps are covered via length + last preview so token output
// repaints the screen even when thought/tokens text hasn't flipped yet.
function deskHash(agent: AgentNode, lang: string): string {
  const steps = agent.recent_steps;
  const last = steps.length > 0 ? steps[steps.length - 1] : undefined;
  return [
    agent.status,
    agent.current_tool ?? '',
    (agent.current_thought ?? '').slice(0, 120),
    agent.last_error ?? '',
    agent.input_tokens,
    agent.output_tokens,
    agent.has_error ? 'e' : '',
    lang,
    steps.length,
    last ? `${last.tool_name ?? last.role}|${(last.preview ?? '').slice(0, 40)}` : '',
  ].join('|');
}

export const WorkstationDesk = memo(function WorkstationDesk({
  agent,
  placement,
  selected,
  theme,
  lang,
  showMonitors = true,
  onSelect,
  onDoubleClick,
}: WorkstationDeskProps) {
  const ringRef = useRef<THREE.Mesh>(null);
  const beaconRef = useRef<THREE.MeshStandardMaterial>(null);
  const fan1Ref = useRef<THREE.Mesh>(null);
  const fan2Ref = useRef<THREE.Mesh>(null);
  const tickRef = useRef(-1);
  const hashRef = useRef('');
  const pctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const sctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const statusMeta = getStatusMeta(agent.status, lang);
  const isActive =
    agent.status === 'thinking' ||
    agent.status === 'tool_use' ||
    agent.status === 'working';
  const isDark = theme === 'dark';

  // Merged static shell (module-scope, shared across desks) — ~54 static
  // meshes collapsed into ≤4 draw calls.
  const staticGeos = useMemo(() => getDeskStatic(theme), [theme]);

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
    pctxRef.current = primaryCanvas.getContext('2d');
    sctxRef.current = secondaryCanvas.getContext('2d');
    hashRef.current = deskHash(agent, lang);
    tickRef.current = 0;
    if (pctxRef.current) {
      drawAgentPrimaryScreen(pctxRef.current, primaryCanvas.width, primaryCanvas.height, agent, 0, lang);
      primaryTex.needsUpdate = true;
    }
    if (sctxRef.current) {
      drawAgentSecondaryScreen(sctxRef.current, secondaryCanvas.width, secondaryCanvas.height, agent, 0, lang);
      secondaryTex.needsUpdate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryCanvas, primaryTex, secondaryCanvas, secondaryTex]);

  useEffect(
    () => () => {
      primaryTex.dispose();
      secondaryTex.dispose();
    },
    [primaryTex, secondaryTex]
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringRef.current && selected) {
      const s = 1.04 + 0.04 * Math.sin(t * 3.5);
      ringRef.current.scale.set(s, s, 1);
    }
    if (beaconRef.current && agent.has_error) {
      beaconRef.current.emissiveIntensity = 0.6 + 1.8 * Math.abs(Math.sin(t * 6.0));
    }
    if (isActive) {
      if (fan1Ref.current) fan1Ref.current.rotation.z = t * 14;
      if (fan2Ref.current) fan2Ref.current.rotation.z = -t * 14;
    }

    // Redraw screens only when the data hash changes (idle agents: once ever).
    // Active agents additionally get a 1Hz animated refresh (cursor blink /
    // waveform in screenTextures.ts keyed off `tick`) — 1 upload/s per active
    // desk instead of a constant 2Hz redraw + upload.
    const h = deskHash(agent, lang);
    const animStep = isActive ? Math.floor(t) : 0;
    if (h !== hashRef.current || animStep !== tickRef.current) {
      hashRef.current = h;
      tickRef.current = animStep;
      if (pctxRef.current) {
        drawAgentPrimaryScreen(pctxRef.current, primaryCanvas.width, primaryCanvas.height, agent, animStep, lang);
        primaryTex.needsUpdate = true;
      }
      if (sctxRef.current) {
        drawAgentSecondaryScreen(sctxRef.current, secondaryCanvas.width, secondaryCanvas.height, agent, animStep, lang);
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

      {/* Red Error Alert Beacon on Desk Corner — emissive sprite glow, no pointLight
          (toggling light count recompiles all materials) */}
      {agent.has_error && (
        <group position={[-0.78, 0.77, -0.34]}>
          <mesh position={[0, 0.03, 0]} geometry={sharedCylinder(0.045, 0.055, 0.06)}
            material={sharedMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.4 })} />
          <mesh position={[0, 0.09, 0]} geometry={sharedSphere(0.042, 14)}>
            <meshStandardMaterial
              ref={beaconRef}
              color="#ef4444"
              emissive="#ef4444"
              emissiveIntensity={1.8}
            />
          </mesh>
          <sprite position={[0, 0.16, 0]} scale={[0.55, 0.55, 1]}>
            <spriteMaterial color="#ef4444" transparent opacity={0.35} depthWrite={false} />
          </sprite>
        </group>
      )}

      {/* Merged static shell: desk top, legs, crossbar, tower shell, monitor
          mount/bezels, lamp, mat, mouse dock, headset stand, mug, notebook,
          chair — ~54 meshes in ≤4 draw calls, shared across desks. */}
      {staticGeos.rough && (
        <mesh geometry={staticGeos.rough} material={sharedVertexMaterial('rough')} castShadow receiveShadow />
      )}
      {staticGeos.satin && (
        <mesh geometry={staticGeos.satin} material={sharedVertexMaterial('satin')} castShadow receiveShadow />
      )}
      {staticGeos.metal && (
        <mesh geometry={staticGeos.metal} material={sharedVertexMaterial('metal')} castShadow receiveShadow />
      )}
      {staticGeos.glass && (
        <mesh geometry={staticGeos.glass} material={sharedVertexMaterial('glass')} />
      )}

      {/* Front LED Status Strip + Mini Token Activity Gauge (unit box scaled —
          no geometry realloc as tokens grow) */}
      <mesh position={[0, 0.74, -0.472]} geometry={sharedBox(1.62, 0.022, 0.015)}
        material={sharedMaterial({
          color: statusMeta.color,
          emissive: statusMeta.color,
          emissiveIntensity: isActive ? 1.4 : isDark ? 0.25 : 0.4,
        })} />
      <mesh position={[0, 0.773, 0.45]} geometry={sharedBox(1, 0.008, 0.018)}
        scale={[Math.max(0.12, Math.min(1.1, ((agent.input_tokens + agent.output_tokens) / 250000) * 1.1)), 1, 1]}
        material={sharedMaterial({
          color: statusMeta.color,
          emissive: statusMeta.color,
          emissiveIntensity: isActive ? 1.2 : 0.35,
        })} />

      {/* Under-Desk PC: RGB strip + GPU bar + fans (tower shell merged static) */}
      <group position={[0.64, 0.24, -0.04]}>
        <mesh position={[-0.08, 0, 0.225]} geometry={sharedBox(0.012, 0.38, 0.008)}
          material={sharedMaterial({
            color: statusMeta.color,
            emissive: statusMeta.color,
            emissiveIntensity: isActive ? 1.5 : 0.4,
          })} />
        <mesh position={[-0.075, -0.03, 0.02]} geometry={sharedBox(0.035, 0.022, 0.24)}
          material={sharedMaterial({
            color: statusMeta.color,
            emissive: statusMeta.color,
            emissiveIntensity: isActive ? 1.3 : 0.35,
          })} />
        {[0.09, -0.11].map((fy, fi) => (
          <mesh
            key={fi}
            ref={fi === 0 ? fan1Ref : fan2Ref}
            position={[-0.095, fy, 0.14]}
            rotation={[0, Math.PI / 2, 0]}
            geometry={sharedBox(0.09, 0.016, 0.01)}
            material={sharedMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 0.9 })}
          />
        ))}
      </group>

      {/* Dual Monitor Setup — mount arms, bezels, webcam body merged static;
          screens + power/webcam LEDs live. Hidden by Settings → showMonitors. */}
      {showMonitors && (
      <group position={[0, 0.77, -0.26]}>
        {/* Main Code / Reasoning Screen + Top Webcam */}
        <group position={[-0.22, 0.35, 0.03]} rotation={[0, 0.1, 0]}>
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
          <mesh position={[0.32, -0.215, 0.02]} geometry={sharedSphere(0.006, 8)}
            material={sharedMaterial({
              color: statusMeta.color,
              emissive: statusMeta.color,
              emissiveIntensity: 1.5,
            })} />
          {/* Top Clip-On Webcam Lens */}
          <group position={[0, 0.25, 0.01]}>
            <mesh position={[0, 0, 0.017]} geometry={sharedCylinder(0.008, 0.008, 0.006)}
              material={sharedMaterial({
                color: '#020617',
                emissive: '#38bdf8',
                emissiveIntensity: isActive ? 1.2 : 0.2,
              })} />
          </group>
        </group>

        {/* Secondary Live Metrics Screen */}
        <group position={[0.42, 0.35, 0.06]} rotation={[0, -0.22, 0]}>
          <mesh position={[0, 0, 0.02]}>
            <planeGeometry args={[0.38, 0.41]} />
            <meshBasicMaterial map={secondaryTex} toneMapped={false} />
          </mesh>
        </group>
      </group>
      )}

      {/* Desk Lamp Head (base + arm merged static) */}
      <mesh position={[0.71, 1.11, -0.18]} rotation={[0, 0, 0.35]}
        geometry={sharedBox(0.14, 0.025, 0.05)}
        material={sharedMaterial({
          color: '#e2e8f0',
          emissive: isDark ? '#fde68a' : '#ffffff',
          emissiveIntensity: isDark ? 0.9 : 0.3,
        })} />

      {/* Custom 65% Mechanical Keyboard + Wrist Rest + Coiled Cable */}
      <MechanicalKeyboard accentColor={statusMeta.color} isActive={isActive} isDark={isDark} />

      {/* Mouse Scroll Wheel (body + dock merged static) */}
      <group position={[0.28, 0.776, 0.17]}>
        <mesh position={[0, 0.023, -0.026]} rotation={[0, 0, Math.PI / 2]}
          geometry={sharedCylinder(0.008, 0.008, 0.01)}
          material={sharedMaterial({
            color: statusMeta.color,
            emissive: statusMeta.color,
            emissiveIntensity: isActive ? 1.2 : 0.3,
          })} />
      </group>

      {/* Headset Earcups (stand + arch merged static; 2 cups → 1 mesh) */}
      <group position={[-0.74, 0.77, -0.04]} rotation={[0, 0.35, 0]}>
        <mesh geometry={getEarcupGeo()}
          material={sharedMaterial({
            color: '#1e293b',
            emissive: statusMeta.color,
            emissiveIntensity: 0.25,
            roughness: 0.55,
          })} />
      </group>

      {/* Desk & Project Label — baked canvas plates, no troika text per desk */}
      <DeskLabelPlate
        text={placement.deskLabel}
        color={isDark ? '#94a3b8' : '#475569'}
        position={[0.62, 0.78, 0.39]}
      />
      {agent.project_name && (
        <DeskLabelPlate
          text={agent.project_name.slice(0, 16)}
          color={agent.project_color || '#38bdf8'}
          position={[-0.45, 0.78, 0.39]}
        />
      )}

      {/* Chair Back Glow Strip (chair shell merged static) */}
      <mesh position={[0, 0.76, 0.975]} rotation={[0.08, 0, 0]}
        geometry={sharedBox(0.28, 0.038, 0.01)}
        material={sharedMaterial({
          color: statusMeta.color,
          emissive: statusMeta.color,
          emissiveIntensity: 0.65,
        })} />
    </group>
  );
});
