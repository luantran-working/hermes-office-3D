import * as THREE from 'three';

/**
 * Module-scope caches for three.js objects shared across ALL desks/agents.
 * Creating one MeshStandardMaterial / BufferGeometry per mesh per agent was
 * the main memory leak + program-switch cost: with 12-20 desks the scene held
 * ~1.900 unique materials. Everything here is built once and never disposed
 * (bounded caches), so roster churn cannot leak GPU memory.
 */

// ---------------------------------------------------------------- materials
type StdParams = {
  color: string;
  metalness?: number;
  roughness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
};

const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function sharedMaterial(p: StdParams): THREE.MeshStandardMaterial {
  const key = [
    p.color,
    p.metalness ?? 0,
    p.roughness ?? 1,
    p.emissive ?? '',
    p.emissiveIntensity ?? 1,
    p.transparent ? 1 : 0,
    p.opacity ?? 1,
  ].join('|');
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: p.color,
      metalness: p.metalness ?? 0,
      roughness: p.roughness ?? 1,
      emissive: p.emissive ?? '#000000',
      emissiveIntensity: p.emissiveIntensity ?? 1,
      transparent: p.transparent ?? false,
      opacity: p.opacity ?? 1,
    });
    matCache.set(key, m);
  }
  return m;
}

/** Vertex-color material for merged static geometry (one per bucket). */
const vcCache = new Map<string, THREE.MeshStandardMaterial>();
export function sharedVertexMaterial(
  bucket: 'rough' | 'satin' | 'metal' | 'glass',
): THREE.MeshStandardMaterial {
  let m = vcCache.get(bucket);
  if (!m) {
    const params: Record<string, THREE.MeshStandardMaterialParameters> = {
      rough: { roughness: 0.85, metalness: 0.0 },
      satin: { roughness: 0.45, metalness: 0.15 },
      metal: { roughness: 0.3, metalness: 0.75 },
      glass: {
        roughness: 0.1,
        metalness: 0.9,
        transparent: true,
        opacity: 0.68,
      },
    };
    m = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      ...params[bucket],
    });
    vcCache.set(bucket, m);
  }
  return m;
}

// ---------------------------------------------------------------- geometries
const geoCache = new Map<string, THREE.BufferGeometry>();

export function sharedBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `box|${w}|${h}|${d}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}

export function sharedCylinder(
  rt: number,
  rb: number,
  h: number,
  seg = 12,
): THREE.BufferGeometry {
  const key = `cyl|${rt}|${rb}|${h}|${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg);
    geoCache.set(key, g);
  }
  return g;
}

export function sharedSphere(r: number, seg = 12): THREE.BufferGeometry {
  const key = `sph|${r}|${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, seg, seg);
    geoCache.set(key, g);
  }
  return g;
}

// ------------------------------------------------------- merge with colors
export type Bucket = 'rough' | 'satin' | 'metal' | 'glass';

export interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: string;
  matrix?: THREE.Matrix4;
  bucket: Bucket;
}

const _c = new THREE.Color();

/** Fill `color` attribute, apply matrix, and merge parts per bucket. */
export function mergeByBucket(
  parts: ColoredPart[],
  mergeFn: (geos: THREE.BufferGeometry[]) => THREE.BufferGeometry,
): Partial<Record<Bucket, THREE.BufferGeometry>> {
  const out: Partial<Record<Bucket, THREE.BufferGeometry>> = {};
  const byBucket = new Map<Bucket, THREE.BufferGeometry[]>();
  for (const p of parts) {
    const src = p.geo.clone();
    // Normalize: mergeGeometries requires all-indexed or all-non-indexed.
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    if (p.matrix) g.applyMatrix4(p.matrix);
    _c.set(p.color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _c.r;
      arr[i * 3 + 1] = _c.g;
      arr[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    // Drop uv2-style extras that break merging; keep position/normal/uv/color.
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') {
        g.deleteAttribute(name);
      }
    }
    const list = byBucket.get(p.bucket);
    if (list) list.push(g);
    else byBucket.set(p.bucket, [g]);
  }
  for (const [bucket, geos] of byBucket) {
    // mergeGeometries needs consistent attributes; ensure uv exists everywhere.
    for (const g of geos) {
      if (!g.attributes.uv) {
        const n = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      }
    }
    out[bucket] = mergeFn(geos);
    for (const g of geos) g.dispose();
  }
  return out;
}

/** Compose parent/group + local transforms into one matrix (no hand math). */
const _a = new THREE.Object3D();
const _b = new THREE.Object3D();
export function composeMatrix(
  parentPos: [number, number, number],
  parentEuler: [number, number, number] | undefined,
  localPos: [number, number, number],
  localEuler?: [number, number, number],
): THREE.Matrix4 {
  _a.position.set(...parentPos);
  _a.rotation.set(...(parentEuler ?? [0, 0, 0]));
  _a.updateMatrix();
  _b.position.set(...localPos);
  _b.rotation.set(...(localEuler ?? [0, 0, 0]));
  _b.updateMatrix();
  return _a.matrix.clone().multiply(_b.matrix);
}

export type V3 = [number, number, number];
export const I3: V3 = [0, 0, 0];
