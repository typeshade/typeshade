import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { buildGlCompute } from './passes/gl-compute.js';
import { runGlCompute } from './gl-compute.js';
import { readbackGl } from './testing/readback-gl.js';

const sourceOf = (size: number) => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([${String(size)}]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = 1.;
}
`;

interface Layout {
  readonly width: number;
  readonly layerRows: number;
}

async function chunked(layout: Layout, maxLayers: number, size: number, groups: number) {
  const p = buildGlCompute(bothTake(sourceOf(size)).result.module, 'main', layout);
  const n = size * groups;
  const context = readbackGl({
    program: p,
    invocations: n,
    maxLayers,
    record: () => ({ pc: p.done }),
  });
  const report = await runGlCompute(context.gl, p, {
    workgroups: [groups, 1, 1],
    memory: { out: new Uint32Array(n) },
  });
  const rgbaInteger = context.constants('RGBA_INTEGER');
  const copies = context.calls.filter(
    (c) => c[0] === 'texSubImage3D' && c[9] === rgbaInteger && typeof c[11] === 'number',
  );
  const controls = context.calls.filter(
    (c) => c[0] === 'bufferData' && c[2] instanceof Uint32Array && c[2].length >= 8,
  );
  const roots = p.roots.length;
  return {
    p,
    report,
    roots,
    draws: context.draws.filter((d) => d.program === 0),
    reads: context.reads.filter((r) => r.texture >= roots),
    copies: copies.map((c) => ({ layer: c[5] as number, rows: c[7] as number })),
    bases: controls.map((c) => (c[2] as Uint32Array)[6]),
  };
}

describe('a dispatch of more than one chunk of records', () => {
  it('draws each chunk in batches of at most 64 layers, with the base of its chunk', async () => {
    const r = await chunked({ width: 4, layerRows: 1 }, 100, 6, 25);
    const batches = [
      [0, 64, 0],
      [64, 36, 0],
      [100, 50, 100],
    ] as const;
    const slices = r.p.slices;
    expect(slices).toBe(1);
    expect(r.draws.map((d) => [d.first, d.count])).toEqual(
      batches.flatMap(([first, count]) => Array.from({ length: slices }, () => [first, count])),
    );
    expect(r.bases).toEqual(
      batches.flatMap(([, , base]) => Array.from({ length: slices }, () => base)),
    );
    expect(r.draws.map((d) => d.units[r.roots + 1])).toEqual(
      [0, 0, 1].flatMap((chunk) => Array.from({ length: slices }, () => r.roots + chunk)),
    );
    expect(r.report).toMatchObject({ passes: 1 });
  });

  it('copies each batch back into the layers of its chunk, from layer 0 of every chunk', async () => {
    const r = await chunked({ width: 4, layerRows: 1 }, 100, 6, 25);
    const layers = [
      ...Array.from({ length: 100 }, (_, l) => l),
      ...Array.from({ length: 50 }, (_, l) => l),
    ];
    expect(r.p.slices).toBe(1);
    expect(r.copies.map((c) => c.layer)).toEqual(
      layers.flatMap((l) => Array.from({ length: r.p.slices }, () => l)),
    );
    expect(new Set(r.copies.map((c) => c.rows))).toEqual(new Set([1]));
  });

  it('reads one rectangle for each layer of each chunk, and the last layer is as short as its rows', async () => {
    const r = await chunked({ width: 4, layerRows: 4 }, 2, 5, 2);
    const head = Math.ceil((r.p.keysAt + 3) / 4);
    expect(r.reads.map((x) => [x.texture - r.roots, x.layer, x.x, x.w, x.h])).toEqual([
      [0, 0, 0, head, 4],
      [0, 1, 0, head, 4],
      [1, 0, 0, head, 2],
    ]);
    expect(r.reads.map((x) => x.offset)).toEqual([0, head * 16, head * 32]);
    expect(r.draws.map((d) => [d.first, d.count])).toEqual(
      [
        [0, 8],
        [8, 2],
      ].flatMap(([first, count]) => Array.from({ length: r.p.slices }, () => [first, count])),
    );
    expect(r.copies).toEqual(
      [
        { layer: 0, rows: 4 },
        { layer: 1, rows: 4 },
        { layer: 0, rows: 2 },
      ].flatMap((c) => Array.from({ length: r.p.slices }, () => c)),
    );
  });
});

describe('a write log of more than three keys', () => {
  it('reads the keys past the third from a second rectangle of texels, at their own pixel', async () => {
    const layout = { width: 4, layerRows: 1 };
    const p = buildGlCompute(bothTake(sourceOf(4)).result.module, 'main', layout);
    const out = p.roots.findIndex((r) => r.name === 'out');
    const word = (i: number, s: number): number => {
      if (s < 3) return 4 * s;
      if (s === 3) return i === 2 ? 12 : 0;
      return i === 1 ? 16 : 0;
    };
    const context = readbackGl({
      program: p,
      invocations: 4,
      record: (read, i) =>
        read === 0
          ? {
              pc: p.done,
              count: 5,
              keys: [0, 1, 2, 3, 4].map((s) => ((out << 28) | word(i, s)) >>> 0),
            }
          : { pc: p.done },
    });
    await runGlCompute(context.gl, p, {
      workgroups: [1, 1, 1],
      memory: { out: new Uint32Array(32) },
    });
    const head = Math.ceil((p.keysAt + 3) / 4);
    const last = Math.ceil((p.keysAt + 5) / 4);
    const chunkReads = context.reads.filter((r) => r.texture > p.roots.length - 1);
    expect(chunkReads.filter((r) => r.x === 0).map((r) => r.w)).toEqual(
      Array.from({ length: 4 }, () => head),
    );
    expect(chunkReads.filter((r) => r.x === head).map((r) => r.w)).toEqual(
      Array.from({ length: 4 }, () => last - head),
    );
    const scatter = context.draws.filter((d) => d.program === 1);
    expect(scatter.map((d) => [d.uniforms['u_layer'], d.first, d.count])).toEqual([
      [0, 0, 20],
      [1, 0, 20],
      [2, 0, 20],
      [4, 5, 5],
      [3, 10, 5],
    ]);
  });
});
