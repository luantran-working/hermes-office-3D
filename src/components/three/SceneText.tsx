import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Text as TroikaText } from 'troika-three-text';
import type { ReactNode } from 'react';
import { SCENE_FONT_URL } from './sceneFont';

interface SceneTextProps {
  children?: ReactNode;
  position?: [number, number, number];
  rotation?: [number, number, number];
  fontSize?: number;
  color?: string;
  anchorX?: 'left' | 'center' | 'right' | number;
  anchorY?: 'top' | 'top-baseline' | 'middle' | 'bottom-baseline' | 'bottom' | number;
  letterSpacing?: number;
  outlineWidth?: number;
  outlineColor?: string;
  maxWidth?: number;
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  [key: string]: unknown;
}

/**
 * 3D label with **no network dependency**.
 *
 * drei's `<Text>` wraps troika in `suspend(() => preloadFont({ font }))`, which
 * falls back to downloading Roboto from fonts.gstatic.com. Inside the packaged
 * Tauri WebView2 that request can hang forever, suspending the whole canvas and
 * leaving a flat background — the "black office" bug. This component drives
 * troika directly with the bundled font and never suspends.
 */
export function SceneText({ children, ...props }: SceneTextProps) {
  const invalidate = useThree((state) => state.invalidate);
  const mesh = useMemo(() => new TroikaText(), []);

  const text = useMemo(() => {
    let out = '';
    const walk = (node: ReactNode): void => {
      if (typeof node === 'string' || typeof node === 'number') out += node;
      else if (Array.isArray(node)) node.forEach(walk);
    };
    walk(children);
    return out;
  }, [children]);

  useEffect(() => {
    mesh.font = SCENE_FONT_URL;
    mesh.text = text;
    let cancelled = false;
    mesh.sync(() => {
      if (!cancelled) invalidate();
    });
    return () => {
      cancelled = true;
    };
  }, [mesh, text, invalidate]);

  useEffect(() => () => mesh.dispose(), [mesh]);

  return <primitive object={mesh} {...props} />;
}
