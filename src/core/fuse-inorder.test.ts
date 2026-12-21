// Verifies: Rule 11.13 (docs/language-design.md; traced in reqs/).

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../compiler/ts/host-face.js';
import { fuse } from '../fuse.js';
import { array } from '../runtime.js';
import type { Buffer } from '../runtime/resource.js';
import type { f32 } from '../runtime/host-types.js';
import { NO_PLANNER } from './fuse-inorder.js';
import { fuseSlot } from './fuse-scope.js';
import { kernelQueue } from './resident.js';

const installed = fuseSlot.planner;
beforeAll(() => {
  fuseSlot.planner = undefined;
});

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  fuseSlot.planner = installed;
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const OPS = `"use typeshade";
export function add(out: array<f32>, a: array<f32>, b: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + b[i]; }
}
export function mul(out: array<f32>, a: array<f32>, b: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] * b[i]; }
}
export function relu(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = max(x[i], 0.); }
}
`;

type Op = (...a: unknown[]) => Promise<unknown>;

async function load(): Promise<Record<'add' | 'mul' | 'relu', Op>> {
  const face = hostFace(OPS, { fileName: '/app/ops.shade.ts', runtime: RUNTIME, fuse: true });
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-inorder-'));
  dirs.push(dir);
  const file = join(dir, 'ops.shade.mjs');
  writeFileSync(file, face.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as never;
}

const floats = (...xs: number[]): Float32Array => Float32Array.of(...xs);
const live = (...xs: number[]): Buffer<f32> => array(floats(...xs));
const zeros = (n: number): Buffer<f32> => array(new Float32Array(n));

describe('the executor of a build that carries no fuse planner', () => {
  it('runs a chain in order and gives the bits that the calls give run apart', async () => {
    const m = await load();
    const [a, b, c] = [live(1, -2, 3, -4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    const [t2, u2, apart] = [zeros(4), zeros(4), zeros(4)];
    await m.add(t2, a, b);
    await m.mul(u2, t2, c);
    await m.relu(apart, u2);
    await kernelQueue.idle();
    expect(await out.read()).toEqual(floats(4, 0, 8, 0));
    expect(await out.read()).toEqual(await apart.read());
  });

  it('reports one group a call, and says why the later ones stand apart', async () => {
    const m = await load();
    const [a, b] = [live(1, 2), live(3, 4)];
    const [t, out] = [zeros(2), zeros(2)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.relu(out, t);
    });
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'cpu',
      dispatches: 0,
      submissions: 0,
      inOrder: true,
      groups: [
        { calls: ['add'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['relu'], fused: false, tier: 'cpu', dispatches: 0, why: NO_PLANNER },
      ],
    });
  });

  it('runs a scope that holds a scratch array', async () => {
    const m = await load();
    const out = zeros(2);
    await expect(
      fuse((scope) => {
        const t = scope.scratch(2);
        void m.add(t, live(1, 2), live(3, 4));
        void m.relu(out, t);
      }),
    ).resolves.toMatchObject({ groups: [{ calls: ['add'] }, { calls: ['relu'] }] });
    expect(await out.read()).toEqual(floats(4, 6));
  });
});

describe('the module that the in-order executor shares with the planner', () => {
  const IMPORT =
    /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+['"](\.[^'"]+)['"]|(?:^|\n)\s*import\s+['"](\.[^'"]+)['"]/g;

  const closure = (root: string): Set<string> => {
    const seen = new Set<string>();
    const stack = [root];
    while (stack.length > 0) {
      const file = stack.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      for (const m of readFileSync(file, 'utf8').matchAll(IMPORT)) {
        const next = normalize(join(dirname(file), (m[1] ?? m[2])!)).replace(/\.js$/, '.ts');
        if (existsSync(next)) stack.push(next);
      }
    }
    return seen;
  };

  it('reaches neither the fused entry builder, the grouper, the planner nor the WGSL emitter', () => {
    const files = [...closure(resolve(__dirname, 'fuse-inorder.ts'))].map((f) =>
      f.slice(resolve(__dirname, '..').length + 1).replace(/\\/g, '/'),
    );
    for (const forbidden of [
      'core/fuse-entry.ts',
      'core/fuse-group.ts',
      'core/fuse-plan.ts',
      'core/backends/wgsl.ts',
    ])
      expect(files).not.toContain(forbidden);
    expect(files).toContain('core/fuse-run.ts');
  });
});
