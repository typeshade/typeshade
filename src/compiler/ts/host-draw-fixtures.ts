import { afterAll, afterEach, beforeEach, expect, vi } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from './host-face.js';
import { configure } from '../../core/resident.js';

export const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
export const dirs: string[] = [];

export const SOURCE = `"use typeshade";
declare const data: storage<array<f32>>;
declare const k: uniform<f32>;
export function fill(xs: array<f32>, v: f32) {
  for (let i: u32 = 0; i < xs.length; i++) {
    xs[i] = v * f32(i);
  }
}
@fragment export function show(p: builtin<"position">): vec4 {
  return vec4(data[u32(p.x)] * k, 0., 0., 1.);
}
@fragment export function derivative(p: builtin<"position">): vec4 { return vec4(dpdx(p.x)); }
@fragment export function faint(p: builtin<"position">): vec4 { return vec4(1., 0., 0., 0.25); }
declare const tex: texture_2d<f32>;
declare const smp: sampler;
@fragment export function look(p: builtin<"position">): vec4 { return textureSample(tex, smp, p.xy); }
`;

export async function load(): Promise<Record<string, unknown>> {
  const f = hostFace(SOURCE, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-draw-invariants-'));
  dirs.push(dir);
  const file = join(dir, 'm.shade.mjs');
  writeFileSync(file, f.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
}

export class FakeImageData {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(4 * width * height);
  }
}

export class FakeCanvas {
  pixels: Uint8ClampedArray | undefined;
  kinds: string[] = [];
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext(kind: string): unknown {
    this.kinds.push(kind);
    if (kind !== '2d') return null;
    return {
      createImageData: (w: number, h: number) => new FakeImageData(w, h),
      putImageData: (img: FakeImageData) => {
        this.pixels = img.data;
      },
    };
  }
}

export const g = globalThis as Record<string, unknown>;
const GLOBALS = ['OffscreenCanvas', 'HTMLCanvasElement', 'ImageData'];
const saved: Record<string, unknown> = {};

export type Call = (...a: unknown[]) => Promise<void>;
export const reds = (c: FakeCanvas): number[] => [...c.pixels!].filter((_, i) => i % 4 === 0);
export function useCanvasFakes(): void {
  afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });
  beforeEach(() => {
    for (const k of GLOBALS) saved[k] = g[k];
    g['OffscreenCanvas'] = FakeCanvas;
    g['ImageData'] = FakeImageData;
  });
  afterEach(() => {
    for (const k of GLOBALS)
      if (saved[k] === undefined) delete g[k];
      else g[k] = saved[k];
    configure({ prefer: ['webgpu', 'webgl2', 'cpu'] });
    vi.restoreAllMocks();
  });
}
