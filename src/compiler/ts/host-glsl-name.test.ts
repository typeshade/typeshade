// Verifies: Rule 11.10.

import { describe, expect, it } from 'vitest';
import { callDraw } from '../../runtime/host/draw.js';
import { bothTake } from '../../core/testing/both-halves.js';
import { recordingGl } from '../../runtime/testing/gl-names-fixtures.js';
import { hostFace } from './host-face.js';

const SOURCE = `"use typeshade";
declare const texture: texture_2d<f32>;
declare const data: storage<array<f32>>;
@vertex export function vs(vi: builtin<"vertex_index">): vec4 {
  return vec4(f32(vi), 0., 0., 1.);
}
@fragment export function fs(p: builtin<"position">): vec4 {
  return textureLoad(texture, vec2i(0), 0) + p;
}
@compute([8]) export function fill(gid: builtin<"global_invocation_id">) {
  data[gid.x] = f32(gid.x);
}
export function half(out: f32[], texture: f32[]) {
  for (let i = 0; i < out.length; i++) out[i] = texture[i] * 2.;
}
`;

const faces = () => {
  const f = hostFace(SOURCE, { fileName: '/app/glsl-name.shade.ts' });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return f.exports!;
};

describe('the generated host module carries the GLSL name where a WebGL2 reader looks it up (Proposal 0151, stage 2)', () => {
  const halves = bothTake(SOURCE);

  it('reads the same source in both halves', () => {
    expect(halves.editor).toEqual([]);
  });

  it('gives each binding of a draw entry a GLSL name, respelled where GLSL reserves the authored one', () => {
    const fragment = faces().find((e) => e.kind === 'fragment');
    if (fragment?.kind !== 'fragment') throw new Error('no fragment entry');
    const byName = Object.fromEntries(fragment.entry.bindings.map((b) => [b.name, b.glsl]));
    expect(byName).toEqual({ texture: 'texture_' });
  });

  it('gives a compute entry no GLSL name, because no WebGL2 reader looks one up', () => {
    const compute = faces().find((e) => e.kind === 'compute');
    if (compute?.kind !== 'compute') throw new Error('no compute entry');
    expect(compute.entry.bindings.length).toBeGreaterThan(0);
    for (const b of compute.entry.bindings) expect(b).not.toHaveProperty('glsl');
  });

  it('gives a kernel loop the GLSL name of each array it reads', () => {
    const kernel = faces().find((e) => e.kind === 'kernel');
    if (kernel?.kind !== 'kernel') throw new Error('no kernel');
    const loop = (kernel.face as { gl?: { loops: { reads: { param: string; glsl: string }[] }[] } })
      .gl!.loops[0]!;
    expect(loop.reads.map((r) => [r.param, r.glsl])).toEqual([['texture', 'texture_']]);
  });

  it('locates the sampler of a generated draw entry by the GLSL name, not the authored one', async () => {
    const fragment = faces().find((e) => e.kind === 'fragment');
    if (fragment?.kind !== 'fragment') throw new Error('no fragment entry');
    const g = globalThis as Record<string, unknown>;
    const saved = { OffscreenCanvas: g.OffscreenCanvas, ImageBitmap: g.ImageBitmap };
    const { gl, calls } = recordingGl();
    g.OffscreenCanvas = class {
      width = 2;
      height = 2;
      getContext(kind: string): unknown {
        return kind === 'webgl2' ? gl : null;
      }
    };
    g.ImageBitmap = class {
      width = 2;
      height = 2;
    };
    try {
      const entry = { ...fragment.entry, wgsl: '' };
      const canvas = new (g.OffscreenCanvas as new () => object)();
      await callDraw({} as never, entry, 2, canvas, {
        texture: new (g.ImageBitmap as new () => object)(),
      });
      expect(calls).toContainEqual(['getUniformLocation', [expect.anything(), 'texture_']]);
      expect(calls).not.toContainEqual(['getUniformLocation', [expect.anything(), 'texture']]);
    } finally {
      for (const k of ['OffscreenCanvas', 'ImageBitmap'] as const) {
        if (saved[k] === undefined) delete g[k];
        else g[k] = saved[k];
      }
    }
  });
});
