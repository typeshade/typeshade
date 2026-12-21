// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { hostFace } from '../compiler/ts/host-face.js';
import { emitModuleAt } from './backends/wgsl.js';
import { fusedFor } from './fuse-entry.js';
import { assignSlots, groupCalls, type GroupCall } from './fuse-group.js';
import type { KernelFace } from './host-kernel.js';

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');

const SOURCE = `"use typeshade";
const K: f32 = sqrt(-1.);
const J: f32 = 3e38 * 10.;
export function addK(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = x[i] + K; }
}
export function addJ(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = x[i] + J; }
}
`;

function faces(): Map<string, KernelFace> {
  const g = hostFace(SOURCE, { fileName: '/app/m.shade.ts', runtime: RUNTIME, fuse: true });
  expect(g.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const out = new Map<string, KernelFace>();
  for (const e of g.exports ?? []) if (e.kind === 'kernel') out.set(e.name, e.face);
  return out;
}

describe('a kernel function that reads a lifted constant (F6)', () => {
  it('keeps its GPU and WebGL2 faces, each with the let of the constant', () => {
    const addK = faces().get('addK')!;
    expect(addK.noWebgl2).toBeUndefined();
    expect(addK.gpu).toBeDefined();
    expect(addK.gl?.loops[0]?.glsl).toMatch(
      /float _c\d+ = \(-1\.0\);\n {2}float _k_K = sqrt\(_c\d+\);/,
    );
    expect(addK.gpu?.wgsl).toMatch(/let _c\d+ = \(-1\.0\);\n {2}let _k_K = sqrt\(_c\d+\);/);
  });
});

describe('a fused entry over kernel functions that read lifted constants (F6)', () => {
  it('starts the fused entry with the lets of each constant its calls read', () => {
    const k = faces();
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }));
    const calls = [
      { k: k.get('addK')!, arrays: [b, a], range: { start: 0, n: 4 }, tier: 'webgpu' },
      { k: k.get('addJ')!, arrays: [c, b], range: { start: 0, n: 4 }, tier: 'webgpu' },
    ] as unknown as GroupCall[];
    expect(groupCalls(calls, 8, new Set()).map((g) => g.calls.length)).toEqual([2]);
    const { slots } = assignSlots(calls);
    const fused = fusedFor(
      calls.map((call, m) => ({ k: call.k, slots: slots[m]! })),
      [],
    );
    if ('none' in fused) throw new Error(fused.none);
    const wgsl = emitModuleAt(fused.module, 'O1');
    expect(wgsl).toMatch(
      /fn fused_addK_addJ[^]*let _k_K = sqrt\(_c\d+\);\n {2}let _k_J = \(_c\d+ \* 10\.0\);/,
    );
    expect(wgsl).not.toMatch(/^const [KJ]\b/m);
  });
});
