import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three-stdlib';
import {
  Bucket,
  ColoredPart,
  V3,
  mergeByBucket,
} from './sharedThree';

/**
 * Static desk geometry merged per theme at module scope.
 * ~54 static meshes (desk top, legs, tower, monitor arms/bezels, lamp, mat,
 * keyboard shell, mouse, headset stand, mug, notebook, full chair) collapse
 * into 4 meshes (one per material bucket). Built once per theme and shared
 * by every desk — roster churn allocates nothing.
 *
 * Dynamic parts stay as individual JSX meshes in WorkstationDesk.tsx:
 * floor ring, error beacon, LED strip, token gauge, PC RGB strip, GPU bar,
 * fans, power/webcam LEDs, earcups, chair glow strip, Enter key, scroll
 * wheel, typing pulse key, accent cable, screens, label plates, keycaps.
 */

type DL = [string, string] | string; // [dark, light] or fixed

const M4 = (p: V3, e?: V3): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(e ?? [0, 0, 0]))),
    new THREE.Vector3(1, 1, 1),
  );

const at = (...ms: THREE.Matrix4[]): THREE.Matrix4 =>
  ms.reduce((a, b) => a.multiply(b));

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, s = 12) =>
  new THREE.CylinderGeometry(rt, rb, h, s);
const rbox = (w: number, h: number, d: number, r: number) =>
  new RoundedBoxGeometry(w, h, d, 3, r);
const tor = (r: number, t: number, arc = Math.PI) =>
  new THREE.TorusGeometry(r, t, 8, 18, arc);

// Parent frames (desk-local)
const TWR: V3 = [0.64, 0.24, -0.04]; // tower group
const MON: V3 = [0, 0.77, -0.26]; // monitor group
const LAMP: V3 = [0.76, 0.77, -0.22];
const KBD: V3 = [-0.08, 0.778, 0.16];
const MSE: V3 = [0.28, 0.776, 0.17];
const HSET: V3 = [-0.74, 0.77, -0.04];
const HSET_R: V3 = [0, 0.35, 0];
const MUG: V3 = [-0.65, 0.77, 0.2];
const NOTE: V3 = [0.64, 0.774, 0.18];
const NOTE_R: V3 = [0, -0.18, 0];
const CHAIR: V3 = [0, 0, 0.72];
const TILT: V3 = [0.075, 0, 0];

interface Spec {
  g: () => THREE.BufferGeometry;
  c: DL;
  b: Bucket;
  m: THREE.Matrix4;
}

function buildSpecs(): Spec[] {
  const S: Spec[] = [];
  const put = (
    g: () => THREE.BufferGeometry,
    c: DL,
    b: Bucket,
    m: THREE.Matrix4,
  ) => S.push({ g, c, b, m });

  // Desk top + legs + crossbar
  put(() => rbox(1.86, 0.06, 0.94, 0.025), ['#1e293b', '#f1f5f9'], 'satin', M4([0, 0.74, 0]));
  for (const sx of [-0.84, 0.84])
    for (const sz of [-0.37, 0.37])
      put(() => box(0.05, 0.72, 0.05), ['#475569', '#64748b'], 'metal', M4([sx, 0.36, sz]));
  put(() => box(1.64, 0.05, 0.08), '#0f172a', 'metal', M4([0, 0.64, -0.34]));

  // Tower
  const mT = M4(TWR);
  put(() => rbox(0.21, 0.44, 0.44, 0.02), '#0f172a', 'metal', mT.clone());
  put(() => box(0.17, 0.38, 0.008), '#1e293b', 'rough', at(mT.clone(), M4([0, 0, 0.222])));
  put(() => box(0.006, 0.36, 0.36), '#020617', 'glass', at(mT.clone(), M4([-0.107, 0, 0])));

  // Monitor mount
  const mM = M4(MON);
  put(() => box(0.14, 0.03, 0.12), '#1e293b', 'metal', at(mM.clone(), M4([0, 0.015, -0.12])));
  put(() => cyl(0.026, 0.028, 0.4, 14), '#334155', 'metal', at(mM.clone(), M4([0, 0.21, -0.14])));
  put(() => box(0.26, 0.032, 0.032), '#475569', 'metal', at(mM.clone(), M4([-0.14, 0.34, -0.06], [0, -0.4, 0])));
  put(() => box(0.38, 0.032, 0.032), '#475569', 'metal', at(mM.clone(), M4([0.22, 0.34, -0.04], [0, 0.35, 0])));
  // Sub-monitors
  const mSL = at(mM.clone(), M4([-0.22, 0.35, 0.03], [0, 0.1, 0]));
  put(() => rbox(0.8, 0.47, 0.035, 0.015), '#0f172a', 'satin', mSL.clone());
  put(() => rbox(0.07, 0.026, 0.032, 0.008), '#1e293b', 'metal', at(mSL.clone(), M4([0, 0.25, 0.01])));
  const mSR = at(mM.clone(), M4([0.42, 0.35, 0.06], [0, -0.22, 0]));
  put(() => rbox(0.44, 0.47, 0.035, 0.015), '#0f172a', 'satin', mSR.clone());

  // Lamp (base + arm; head stays dynamic)
  const mL = M4(LAMP);
  put(() => cyl(0.06, 0.065, 0.03, 14), '#334155', 'metal', at(mL.clone(), M4([0, 0.015, 0])));
  put(() => cyl(0.012, 0.012, 0.34, 8), '#475569', 'metal', at(mL.clone(), M4([0, 0.18, 0], [0.15, 0, 0.12])));

  // Desk mat
  put(() => rbox(0.96, 0.006, 0.37, 0.003), ['#0f172a', '#334155'], 'rough', M4([0.05, 0.772, 0.18]));

  // Keyboard shell (tilt group)
  const mK = M4(KBD);
  put(() => rbox(0.45, 0.016, 0.068, 0.006), ['#334155', '#475569'], 'rough', at(mK.clone(), M4([0, 0.004, 0.125])));
  const mTilt = at(mK.clone(), M4([0, 0, 0], TILT));
  put(() => rbox(0.46, 0.022, 0.165, 0.006), ['#1e293b', '#334155'], 'metal', mTilt.clone());
  put(() => box(0.024, 0.013, 0.024), '#f43b5e', 'satin', at(mTilt.clone(), M4([-0.195, 0.018, -0.052])));
  put(() => box(0.145, 0.012, 0.024), ['#334155', '#94a3b8'], 'rough', at(mTilt.clone(), M4([-0.03, 0.018, 0.064])));
  // Cable: connector + outer cable (accent segment stays dynamic)
  const mC = at(mK.clone(), M4([-0.14, 0.005, -0.105]));
  put(() => cyl(0.009, 0.009, 0.035, 10), '#cbd5e1', 'metal', at(mC.clone(), M4([0.075, 0, 0], [0, 0, Math.PI / 2])));
  put(() => cyl(0.004, 0.004, 0.13, 8), '#64748b', 'rough', at(mC.clone(), M4([0.125, 0, -0.055], [Math.PI / 2, 0, -0.35])));

  // Mouse body + dock puck (scroll wheel stays dynamic)
  const mMs = M4(MSE);
  put(() => rbox(0.066, 0.024, 0.112, 0.011), ['#1e293b', '#475569'], 'satin', at(mMs.clone(), M4([0, 0.012, 0])));
  put(() => cyl(0.024, 0.028, 0.012, 14), '#0f172a', 'metal', at(mMs.clone(), M4([0.02, 0.006, -0.11])));

  // Headset stand (earcups stay dynamic — status emissive)
  const mH = M4(HSET, HSET_R);
  put(() => cyl(0.06, 0.065, 0.016, 16), '#1e293b', 'metal', at(mH.clone(), M4([0, 0.008, 0])));
  put(() => cyl(0.009, 0.009, 0.23, 8), '#475569', 'metal', at(mH.clone(), M4([0, 0.125, 0])));
  put(() => tor(0.058, 0.011), '#0f172a', 'rough', at(mH.clone(), M4([0, 0.21, 0])));

  // Mug
  const mMu = M4(MUG);
  const mugC: DL = ['#e2e8f0', '#0284c7'];
  put(() => cyl(0.04, 0.036, 0.095, 16), mugC, 'satin', at(mMu.clone(), M4([0, 0.048, 0])));
  put(() => cyl(0.035, 0.035, 0.006, 14), '#3b1d0f', 'rough', at(mMu.clone(), M4([0, 0.092, 0])));
  put(() => tor(0.02, 0.0055), mugC, 'satin', at(mMu.clone(), M4([-0.04, 0.05, 0], [0, 0, Math.PI / 2])));

  // Notebook + pen
  const mN = M4(NOTE, NOTE_R);
  put(() => rbox(0.14, 0.012, 0.19, 0.003), '#1e293b', 'rough', mN.clone());
  put(() => cyl(0.005, 0.005, 0.14, 8), '#cbd5e1', 'metal', at(mN.clone(), M4([0.085, 0.009, 0], [Math.PI / 2, 0, 0.08])));

  // Chair
  const mCh = M4(CHAIR);
  for (let i = 0; i < 5; i++) {
    const ang = (i * Math.PI * 2) / 5;
    const mS = at(mCh.clone(), M4([0, 0, 0], [0, ang, 0]));
    put(() => box(0.032, 0.022, 0.3), '#334155', 'metal', at(mS.clone(), M4([0, 0.06, 0.15], [0.12, 0, 0])));
    put(() => cyl(0.024, 0.024, 0.022, 10), '#0f172a', 'rough', at(mS.clone(), M4([0, 0.024, 0.28], [0, 0, Math.PI / 2])));
  }
  put(() => cyl(0.032, 0.036, 0.36, 12), '#475569', 'metal', at(mCh.clone(), M4([0, 0.25, 0])));
  put(() => rbox(0.5, 0.075, 0.46, 0.03), '#0f172a', 'rough', at(mCh.clone(), M4([0, 0.44, 0])));
  for (const ax of [-0.27, 0.27]) {
    put(() => box(0.025, 0.13, 0.03), '#475569', 'metal', at(mCh.clone(), M4([ax, 0.5, 0.02])));
    put(() => rbox(0.055, 0.025, 0.22, 0.008), '#1e293b', 'rough', at(mCh.clone(), M4([ax, 0.575, 0])));
  }
  put(() => rbox(0.46, 0.56, 0.065, 0.03), '#1e293b', 'rough', at(mCh.clone(), M4([0, 0.75, 0.22], [0.08, 0, 0])));
  put(() => rbox(0.26, 0.12, 0.06, 0.028), '#0f172a', 'rough', at(mCh.clone(), M4([0, 1.1, 0.24], [0.14, 0, 0])));

  return S;
}

export type DeskStaticSet = Partial<Record<Bucket, THREE.BufferGeometry>>;

const cache = new Map<'dark' | 'light', DeskStaticSet>();

export function getDeskStatic(theme: 'dark' | 'light'): DeskStaticSet {
  let hit = cache.get(theme);
  if (!hit) {
    const idx = theme === 'dark' ? 0 : 1;
    const parts: ColoredPart[] = buildSpecs().map((s) => ({
      geo: s.g(),
      color: Array.isArray(s.c) ? s.c[idx] : s.c,
      matrix: s.m,
      bucket: s.b,
    }));
    hit = mergeByBucket(parts, (geos) => mergeGeometries(geos, false)!);
    for (const p of parts) p.geo.dispose();
    cache.set(theme, hit);
  }
  return hit;
}

// Earcups merged (headset-local frame) — geometry is theme/status independent;
// the single dynamic material is shared per status color in WorkstationDesk.
let _ear: THREE.BufferGeometry | null = null;
export function getEarcupGeo(): THREE.BufferGeometry {
  if (!_ear) {
    _ear = mergeGeometries(
      [-0.058, 0.058].map((hx) => {
        const g = new THREE.CylinderGeometry(0.032, 0.032, 0.024, 14);
        g.rotateZ(Math.PI / 2);
        g.translate(hx, 0.195, 0);
        return g;
      }),
      false,
    )!;
  }
  return _ear;
}
