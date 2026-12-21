import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { buildGlCompute, type GlComputeProgram } from './passes/gl-compute.js';
import { runGlCompute } from './gl-compute.js';
import { readbackGl } from './testing/readback-gl.js';
import { OUT_OF_RANGE_PROGRAMS } from './testing/compute-programs/out-of-range.js';
import { runGlModel } from './testing/gl-model.js';

const moduleOf = (source: string) => bothTake(source).result.module;

const WORKGROUP_ATOMIC = `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
let n: workgroup<array<atomic<u32>, 2>>;
@compute([4]) export function main(
  gid: builtin<"global_invocation_id">,
  li: builtin<"local_invocation_index">,
) {
  out[gid.x] = atomicAdd(n[li % 2], 1);
}
`;

const STORAGE_ATOMIC = `"use typeshade";
declare const n: storage<array<atomic<u32>>, "read_write">;
declare const out: storage<array<u32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = atomicAdd(n[gid.x], 1);
}
`;

async function resolvedOverTwoWorkgroups(p: GlComputeProgram, word: (i: number) => number) {
  const at = Number(Object.keys(p.cuts).find((k) => p.cuts[Number(k)] === 'atomic'));
  const context = readbackGl({
    program: p,
    invocations: 8,
    record: (read, i) => (read === 0 ? { pc: at, request: [word(i), 1, 0] } : { pc: p.done }),
  });
  await runGlCompute(context.gl, p, {
    workgroups: [2, 1, 1],
    memory: { n: new Uint32Array(2), out: new Uint32Array(8) },
  });
  const uploads = context.calls.filter(
    (c) => c[0] === 'texSubImage3D' && c[11] instanceof Uint32Array,
  );
  const dataOf = (format: string) =>
    uploads.filter((c) => c[9] === context.constants(format)).map((c) => c[11] as Uint32Array);
  const control = dataOf('RGBA_INTEGER')[0]!;
  return {
    memory: dataOf('RED_INTEGER')[0]!,
    results: Array.from({ length: 8 }, (_, i) => control[i * 4 + 1]),
  };
}

describe('the atomic resolve of the WebGL2 executor over two workgroups', () => {
  it('gives each workgroup its own copy of a workgroup atomic', async () => {
    const p = buildGlCompute(moduleOf(WORKGROUP_ATOMIC), 'main');
    const r = await resolvedOverTwoWorkgroups(p, (i) => i % 2);
    expect(Array.from(r.memory.slice(0, 4))).toEqual([2, 2, 2, 2]);
    expect(r.results).toEqual([0, 0, 1, 1, 0, 0, 1, 1]);
  });

  it('answers 0 and writes nothing for a word past a workgroup copy', async () => {
    const p = buildGlCompute(moduleOf(WORKGROUP_ATOMIC), 'main');
    const r = await resolvedOverTwoWorkgroups(p, (i) => (i < 4 ? 2 : 0));
    expect(Array.from(r.memory.slice(0, 4))).toEqual([0, 0, 4, 0]);
    expect(r.results).toEqual([0, 0, 0, 0, 0, 1, 2, 3]);
  });

  it('answers 0 and writes nothing for a word past a storage buffer', async () => {
    const p = buildGlCompute(moduleOf(STORAGE_ATOMIC), 'main');
    const r = await resolvedOverTwoWorkgroups(p, (i) => i);
    expect(Array.from(r.memory.slice(0, 3))).toEqual([1, 1, 0]);
    expect(r.results).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('an out-of-range access on the model of the WebGL2 executor', () => {
  const left = (name: string) => {
    const p = OUT_OF_RANGE_PROGRAMS[name]!;
    const bindings = p.bindings();
    runGlModel(moduleOf(p.src), p.entry, p.workgroups, bindings);
    return bindings;
  };

  it('drops the store and reads 0, in the same pass and beside another buffer', () => {
    expect(left('a store and a load out of range, beside another buffer')).toEqual({
      a: [1, 2, 3, 4],
      b: [11, 12, 13, 14],
      out: [11001, 12002, 13003, 14004],
    });
  });

  it('keeps each workgroup copy apart', () => {
    expect(left('a store and a load out of range in workgroup memory')).toEqual({
      out: [1, 2, 3, 4, 5, 6, 7, 8],
    });
  });

  it('answers an atomic operation out of range with 0 and writes nothing', () => {
    expect(left('atomic operations out of range, in storage and in workgroup memory')).toEqual({
      counts: [2, 2, 2, 2],
      out: new Array(8).fill(200000),
    });
  });
});

describe('the roots a write log key can number', () => {
  const sourceOf = (roots: number) => {
    const indices = Array.from({ length: roots - 1 }, (_, i) => i);
    return `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
${indices.map((i) => `let w${String(i)}: workgroup<u32>;`).join('\n')}
@compute([1]) export function main() {
${indices.map((i) => `  w${String(i)} = ${String(i)};`).join('\n')}
  out[0] = ${indices.map((i) => `w${String(i)}`).join(' + ')};
}
`;
  };

  it('builds 16 memory roots', () => {
    expect(buildGlCompute(moduleOf(sourceOf(16)), 'main').roots).toHaveLength(16);
  });

  it('refuses 17 memory roots as not supported yet', () => {
    expect(() => buildGlCompute(moduleOf(sourceOf(17)), 'main')).toThrow(
      /17 memory roots.*not supported yet on the WebGL2 tier \(Rule 11\.8\)/,
    );
  });
});
