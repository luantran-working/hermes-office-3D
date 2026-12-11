import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three-stdlib';
import { ColoredPart, V3, mergeByBucket } from './sharedThree';

/**
 * Merged AgentCharacter sub-assemblies. Limbs animate as whole groups, so
 * parts rigid within one group merge into a single mesh with baked vertex
 * colors. Cached per suit|trim palette (5 palettes) — bounded, never leaks.
 */

const rbox = (w: number, h: number, d: number, r: number) =>
  new RoundedBoxGeometry(w, h, d, 3, r);

const M4 = (p: V3, e?: V3): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(e ?? [0, 0, 0]))),
    new THREE.Vector3(1, 1, 1),
  );

let charMat: THREE.MeshStandardMaterial | null = null;
export function getCharMaterial(): THREE.MeshStandardMaterial {
  if (!charMat) {
    charMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.5,
      metalness: 0.2,
    });
  }
  return charMat;
}

// Shin + shoe (fixed colors — one geometry for all agents)
let _shin: THREE.BufferGeometry | null = null;
export function getShinGeo(): THREE.BufferGeometry {
  if (!_shin) {
    const parts: ColoredPart[] = [
      { geo: rbox(0.1, 0.36, 0.1, 0.03), color: '#1e293b', matrix: M4([0, 0, 0]), bucket: 'satin' },
      { geo: rbox(0.11, 0.07, 0.18, 0.025), color: '#334155', matrix: M4([0, -0.2, -0.03]), bucket: 'satin' },
    ];
    _shin = mergeByBucket(parts, (g) => mergeGeometries(g, false)!).satin!;
    for (const p of parts) p.geo.dispose();
  }
  return _shin;
}

interface PaletteGeos {
  torso: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
}

const palCache = new Map<string, PaletteGeos>();

export function getPaletteGeos(suit: string, trim: string): PaletteGeos {
  const key = `${suit}|${trim}`;
  let hit = palCache.get(key);
  if (!hit) {
    const mk = (parts: ColoredPart[]): THREE.BufferGeometry => {
      const g = mergeByBucket(parts, (gs) => mergeGeometries(gs, false)!).satin!;
      for (const p of parts) p.geo.dispose();
      return g;
    };
    const torso = mk([
      { geo: rbox(0.42, 0.48, 0.25, 0.07), color: suit, matrix: M4([0, 0, 0]), bucket: 'satin' },
      { geo: rbox(0.3, 0.08, 0.26, 0.03), color: trim, matrix: M4([0, 0.22, 0]), bucket: 'satin' },
    ]);
    const forearm = mk([
      { geo: rbox(0.085, 0.32, 0.085, 0.035), color: trim, matrix: M4([0, -0.15, 0]), bucket: 'satin' },
      { geo: new THREE.SphereGeometry(0.052, 12, 12), color: '#e2e8f0', matrix: M4([0, -0.32, 0]), bucket: 'satin' },
    ]);
    const head = mk([
      { geo: rbox(0.32, 0.3, 0.3, 0.09), color: '#e2e8f0', matrix: M4([0, 0, 0]), bucket: 'satin' },
      { geo: rbox(0.25, 0.14, 0.04, 0.03), color: '#020617', matrix: M4([0, 0.01, -0.145]), bucket: 'satin' },
      { geo: new THREE.CylinderGeometry(0.065, 0.065, 0.04, 14), color: trim, matrix: M4([-0.17, 0, 0], [0, 0, Math.PI / 2]), bucket: 'satin' },
      { geo: new THREE.CylinderGeometry(0.065, 0.065, 0.04, 14), color: trim, matrix: M4([0.17, 0, 0], [0, 0, Math.PI / 2]), bucket: 'satin' },
      { geo: new THREE.CylinderGeometry(0.006, 0.006, 0.15, 6), color: '#334155', matrix: M4([-0.145, -0.06, -0.09], [0.45, 0.2, 0]), bucket: 'satin' },
      { geo: new THREE.CylinderGeometry(0.012, 0.015, 0.12, 8), color: '#64748b', matrix: M4([0.1, 0.2, 0.04]), bucket: 'satin' },
    ]);
    hit = { torso, forearm, head };
    palCache.set(key, hit);
  }
  return hit;
}

// Shared single-part geometries (repeated L/R instances)
const singleCache = new Map<string, THREE.BufferGeometry>();
function single(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = singleCache.get(key);
  if (!g) {
    g = make();
    singleCache.set(key, g);
  }
  return g;
}

export const thighGeo = () => single('thigh', () => rbox(0.12, 0.12, 0.3, 0.04));
export const upperArmGeo = () => single('upperArm', () => rbox(0.1, 0.24, 0.1, 0.04));
export const haloGeo = () => single('halo', () => new THREE.SphereGeometry(0.036, 12, 12));
export const eyeGeoTall = () => single('eyeTall', () => new THREE.BoxGeometry(0.045, 0.042, 0.01));
export const eyeGeoFlat = () => single('eyeFlat', () => new THREE.BoxGeometry(0.045, 0.024, 0.01));
export const tipGeo = () => single('tip', () => new THREE.SphereGeometry(0.028, 12, 12));
export const badgeGeo = () => single('badge', () => new THREE.BoxGeometry(0.09, 0.04, 0.015));
