import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { buildGlCompute } from './passes/gl-compute.js';
import { runGlCompute } from './gl-compute.js';
import { readbackGl } from './testing/readback-gl.js';

const layout = { width: 4, layerRows: 2 };

const TWO_WRITTEN = `"use typeshade";
declare const a: storage<array<u32>, "read_write">;
declare const b: storage<array<u32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  a[gid.x] = gid.x;
  b[gid.x] = gid.x;
}
`;

const ONE_WRITTEN = `"use typeshade";
declare const a: storage<array<u32>, "read_write">;
declare const b: storage<array<u32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  a[gid.x] = b[gid.x];
}
`;

const build = (source: string) => buildGlCompute(bothTake(source).result.module, 'main', layout);

async function scattered(source: string, writes: ReadonlyMap<number, readonly [string, number]>) {
  const p = build(source);
  const root = (name: string) => p.roots.findIndex((r) => r.name === name);
  const context = readbackGl({
    program: p,
    invocations: 12,
    maxLayers: 2,
    record: (read, i) => {
      const write = read === 0 ? writes.get(i) : undefined;
      if (write === undefined) return { pc: p.done };
      return { pc: p.done, count: 1, keys: [((root(write[0]) << 28) | write[1]) >>> 0] };
    },
  });
  await runGlCompute(context.gl, p, {
    workgroups: [3, 1, 1],
    memory: { a: new Uint32Array(16), b: new Uint32Array(16) },
  });
  return { p, root, context };
}

const scatterDraws = (context: Awaited<ReturnType<typeof scattered>>['context']) =>
  context.draws
    .filter((d) => d.program === 1)
    .map((d) => ({
      root: d.uniforms['u_root'],
      layer: d.uniforms['u_layer'],
      base: d.uniforms['u_base'],
      first: d.first,
      count: d.count,
      attached: d.attached?.layer,
    }));

describe('the scatter of the writes of one pass', () => {
  it('draws, for each written root and layer, the range from the lowest to the highest writer, cut at each chunk', async () => {
    const { p, root, context } = await scattered(
      TWO_WRITTEN,
      new Map([
        [1, ['a', 3]],
        [6, ['a', 1]],
        [10, ['a', 9]],
        [0, ['b', 0]],
        [11, ['b', 6]],
      ]),
    );
    const a = root('a');
    const b = root('b');
    const expected = [
      { root: a, layer: 0, base: 0, first: 1, count: 3, attached: 0 },
      { root: a, layer: 0, base: 4, first: 4, count: 3, attached: 0 },
      { root: a, layer: 1, base: 8, first: 10, count: 1, attached: 1 },
      { root: b, layer: 0, base: 0, first: 0, count: 4, attached: 0 },
      { root: b, layer: 0, base: 4, first: 4, count: 4, attached: 0 },
      { root: b, layer: 0, base: 8, first: 8, count: 4, attached: 0 },
    ];
    expect(a).toBeLessThan(b);
    expect(scatterDraws(context)).toEqual(expected);
    expect(
      context.draws.filter((d) => d.program === 1).map((d) => d.units[0]! - p.roots.length),
    ).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it('reads back each root that a pass wrote and no other', async () => {
    const { root, context } = await scattered(ONE_WRITTEN, new Map([[2, ['a', 5]]]));
    const written = new Set(context.reads.filter((r) => r.texture < 2).map((r) => r.texture));
    expect(written).toEqual(new Set([root('a')]));
    expect(scatterDraws(context)).toEqual([
      { root: root('a'), layer: 0, base: 0, first: 2, count: 1, attached: 0 },
    ]);
  });
});
