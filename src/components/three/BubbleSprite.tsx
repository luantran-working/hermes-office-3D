import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';

// Shared canvas-texture pool for in-scene speech/activity bubbles (t_6d3e0354).
// One CanvasTexture per unique (accent|title|sub) key, capped with FIFO eviction,
// so N agents share texture objects instead of each mounting a drei <Html>
// overlay that rewrites style.transform every frame.
const bubbleTexCache = new Map<string, THREE.CanvasTexture>();
const MAX_TEX = 48;
// Keys currently attached to a mounted sprite — eviction must never dispose these.
const bubbleTexActive = new Set<string>();

const FONT_STACK = `Onest, 'Segoe UI', system-ui, -apple-system, sans-serif`;

function drawWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxY: number,
): void {
  const words = text.split(/\s+/).filter(Boolean);
  let line = '';
  for (const w of words) {
    const trial = line ? `${line} ${w}` : w;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      y += lineHeight;
      if (y > maxY) return;
      line = w;
    } else {
      line = trial;
    }
  }
  if (line && y <= maxY) ctx.fillText(line, x, y);
}

function makeTexture(title: string, sub: string, accent: string): THREE.CanvasTexture {
  const compact = !title;
  const c = document.createElement('canvas');
  c.width = compact ? 192 : 512;
  c.height = compact ? 80 : 224;
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const r = compact ? 18 : 28;
  ctx.fillStyle = 'rgba(2,6,16,0.88)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = compact ? 4 : 6;
  ctx.beginPath();
  ctx.roundRect(3, 3, W - 6, H - 6, r);
  ctx.fill();
  ctx.stroke();
  // Tail triangle pointing down
  ctx.fillStyle = 'rgba(2,6,16,0.88)';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 14, H - 5);
  ctx.lineTo(W / 2 + 14, H - 5);
  ctx.lineTo(W / 2, H + 14);
  ctx.closePath();
  ctx.fill();
  if (compact) {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `700 30px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(sub).width;
    ctx.fillText(sub, Math.max(12, (W - tw) / 2), H / 2 + 1);
  } else {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `700 34px ${FONT_STACK}`;
    ctx.fillText(title.slice(0, 22), 28, 58);
    ctx.fillStyle = '#b6c2d6';
    ctx.font = `500 28px ${FONT_STACK}`;
    drawWrapped(ctx, sub.slice(0, 90), 28, 106, W - 56, 38, H - 24);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

export function getBubbleTexture(title: string, sub: string, accent: string): THREE.CanvasTexture {
  const key = bubbleTextureKey(title, sub, accent);
  const hit = bubbleTexCache.get(key);
  if (hit) return hit;
  const t = makeTexture(title, sub, accent);
  bubbleTexCache.set(key, t);
  while (bubbleTexCache.size > MAX_TEX) {
    const victim = [...bubbleTexCache.keys()].find((k) => !bubbleTexActive.has(k));
    if (victim === undefined) break; // all textures live — grow instead of breaking a sprite
    bubbleTexCache.get(victim)?.dispose();
    bubbleTexCache.delete(victim);
  }
  return t;
}

export function bubbleTextureKey(title: string, sub: string, accent: string): string {
  return `${accent}|${title.slice(0, 24)}|${sub.slice(0, 90)}`;
}

interface BubbleSpriteProps {
  title: string;
  sub: string;
  accent: string;
  position?: [number, number, number];
  scale?: [number, number, number];
  /** Toggle visibility without unmounting — no remount cost on status change. */
  visible?: boolean;
}

export const BubbleSprite = memo(function BubbleSprite({
  title,
  sub,
  accent,
  position = [0, 2.02, 0],
  scale,
  visible = true,
}: BubbleSpriteProps) {
  const tex = useMemo(() => getBubbleTexture(title, sub, accent), [title, sub, accent]);
  const key = bubbleTextureKey(title, sub, accent);
  useEffect(() => {
    bubbleTexActive.add(key);
    return () => {
      bubbleTexActive.delete(key);
    };
  }, [key]);
  const autoScale: [number, number, number] = title ? [1.15, 0.5, 1] : [0.42, 0.18, 1];
  return (
    <sprite position={position} scale={scale ?? autoScale} visible={visible}>
      <spriteMaterial map={tex} transparent depthWrite={false} />
    </sprite>
  );
});
