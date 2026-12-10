/**
 * Lightweight in-app diagnostics.
 *
 * The packaged Tauri build can fail without printing anything the user can see
 * (the 0.1.5/0.1.6 black office is exactly that). This module keeps a small
 * ring buffer of runtime errors so the UI can surface them on screen instead of
 * dying quietly in a console nobody opens.
 */

export type DiagnosticKind = 'error' | 'unhandledrejection' | 'console' | 'info';

export interface DiagnosticEntry {
  at: number;
  kind: DiagnosticKind;
  message: string;
  detail?: string;
}

const MAX_ENTRIES = 12;
const entries: DiagnosticEntry[] = [];
const listeners = new Set<(all: DiagnosticEntry[]) => void>();
let installed = false;

function emit(): void {
  const snapshot = entries.slice();
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      /* a listener must never break error reporting */
    }
  });
}

export function recordDiagnostic(kind: DiagnosticKind, message: string, detail?: string): void {
  const text = (message || 'unknown error').slice(0, 600);
  const last = entries[entries.length - 1];
  if (last && last.kind === kind && last.message === text) return;
  entries.push({ at: Date.now(), kind, message: text, detail: detail?.slice(0, 1200) });
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
  emit();
}

export function getDiagnostics(): DiagnosticEntry[] {
  return entries.slice();
}

export function clearDiagnostics(): void {
  entries.length = 0;
  emit();
}

export function subscribeDiagnostics(fn: (all: DiagnosticEntry[]) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

/** Attaches one set of global handlers; safe to call from multiple mounts. */
export function installDiagnostics(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event) => {
    const target = event.target as HTMLElement | null;
    // Resource errors bubble here with no message — name the asset instead.
    if (!event.message && target && 'src' in target) {
      recordDiagnostic('error', `Failed to load asset: ${(target as HTMLImageElement).src}`);
      return;
    }
    recordDiagnostic('error', event.message || describe(event.error), event.error?.stack);
  });

  window.addEventListener('unhandledrejection', (event) => {
    recordDiagnostic('unhandledrejection', describe(event.reason), event.reason?.stack);
  });

  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      recordDiagnostic('console', `${level}: ${args.map(describe).join(' ')}`);
      original(...args);
    };
  }
}

export interface WebGLReport {
  ok: boolean;
  renderer: string | null;
  reason?: string;
}

/** Cheap capability probe used by the health card. */
export function describeWebGL(): WebGLReport {
  if (typeof document === 'undefined') return { ok: false, renderer: null, reason: 'no document' };
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ??
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    if (!gl) return { ok: false, renderer: null, reason: 'context creation returned null' };
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : null;
    return { ok: true, renderer };
  } catch (error) {
    return { ok: false, renderer: null, reason: describe(error) };
  }
}
