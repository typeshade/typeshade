import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { buildGlCompute, type GlComputeProgram } from './passes/gl-compute.js';
import { runGlCompute } from './gl-compute.js';
import { readbackGl, type ReadbackGl } from './testing/readback-gl.js';

const FIRST_PASS = 1;
const ALL_RUN = 2;

const build = (source: string) => buildGlCompute(bothTake(source).result.module, 'main');

const atomicSource = (elem: 'u32' | 'i32', call: string, usesResult = true) => `"use typeshade";
declare const cell: storage<atomic<${elem}>, "read_write">;
declare const out: storage<array<${elem}>, "read_write">;
@compute([4]) export function main(li: builtin<"local_invocation_index">) {
  ${usesResult ? `const old = ${call}; out[li] = old;` : `${call};`}
}
`;

const PAIR = `"use typeshade";
declare const cell: storage<atomic<u32>, "read_write">;
declare const out: storage<array<u32>, "read_write">;
@compute([4]) export function main(li: builtin<"local_invocation_index">) {
  const r = atomicCompareExchangeWeak(cell, 0, li + 1);
  out[li] = r.old_value;
  if (r.exchanged) {
    out[li] = r.old_value + 100;
  }
}
`;

const BARRIER = `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
let shared: workgroup<array<u32, 4>>;
@compute([4, 1, 1]) export function main(li: builtin<"local_invocation_index">, gid: builtin<"global_invocation_id">) {
  shared[li] = li;
  workgroupBarrier();
  out[gid.x] = shared[(li + 1) % 4];
}
`;

const cutOf = (p: GlComputeProgram, cut: string): number =>
  Number(Object.keys(p.cuts).find((k) => p.cuts[Number(k)] === cut));

interface Resolved {
  readonly p: GlComputeProgram;
  readonly context: ReadbackGl;
  readonly controls: Uint32Array[];
  readonly flags: number[];
  readonly memoryWrites: { readonly at: number; readonly data: Uint32Array }[];
  readonly drawAt: number[];
}

async function resolved(
  p: GlComputeProgram,
  request: readonly [number, number, number],
  initial: number,
): Promise<Resolved> {
  const at = cutOf(p, 'atomic');
  const cell = p.roots.findIndex((r) => r.name === 'cell');
  const context = readbackGl({
    program: p,
    invocations: 4,
    record: (read) => (read === 0 ? { pc: at, request } : { pc: p.done }),
    memory: (root) => (root === cell ? Uint32Array.of(initial) : new Uint32Array(0)),
  });
  await runGlCompute(context.gl, p, {
    workgroups: [1, 1, 1],
    memory: { cell: Uint32Array.of(initial), out: new Uint32Array(4) },
  });
  return summary(p, context);
}

function summary(p: GlComputeProgram, context: ReadbackGl): Resolved {
  const rgbaInteger = context.constants('RGBA_INTEGER');
  const redInteger = context.constants('RED_INTEGER');
  const sub = context.calls
    .map((c, at) => ({ c, at }))
    .filter(({ c }) => c[0] === 'texSubImage3D' && c[11] instanceof Uint32Array);
  return {
    p,
    context,
    controls: sub.filter(({ c }) => c[9] === rgbaInteger).map(({ c }) => c[11] as Uint32Array),
    flags: context.calls
      .filter((c) => c[0] === 'bufferData' && c[2] instanceof Uint32Array && c[2].length >= 8)
      .map((c) => (c[2] as Uint32Array)[7]!),
    memoryWrites: sub
      .filter(({ c }) => c[9] === redInteger)
      .map(({ c, at }) => ({ at, data: c[11] as Uint32Array })),
    drawAt: context.calls.flatMap((c, at) => (c[0] === 'drawArrays' ? [at] : [])),
  };
}

const resultOf = (r: Resolved, invocation: number): number[] =>
  Array.from(r.controls[0]!.slice(invocation * 4 + 1, invocation * 4 + 3));

describe('the resolve of an atomic operation of the WebGL2 executor', () => {
  it('answers atomicCompareExchangeWeak with the old value and the exchanged flag, in invocation order', async () => {
    const r = await resolved(build(PAIR), [0, 0, 7], 0);
    expect([0, 1, 2, 3].map((i) => resultOf(r, i))).toEqual([
      [0, 1],
      [7, 0],
      [7, 0],
      [7, 0],
    ]);
    expect(r.memoryWrites.map((w) => w.data[0])).toEqual([7]);
  });

  it.each([
    ['i32', 'atomicMin', 5, 0xfffffffe, 0xfffffffe],
    ['i32', 'atomicMax', 0xffffffff, 0, 0],
    ['u32', 'atomicMin', 5, 0xfffffffe, 5],
    ['u32', 'atomicMax', 5, 0xfffffffe, 0xfffffffe],
  ] as const)(
    'compares %s operands of %s as signed or unsigned: %i then %i leaves %i',
    async (elem, fn, initial, operand, left) => {
      const r = await resolved(
        build(atomicSource(elem, `${fn}(cell, 1)`)),
        [0, operand, 0],
        initial,
      );
      expect(r.memoryWrites.map((w) => w.data[0])).toEqual([left]);
      expect(r.controls[0]![1]).toBe(initial);
    },
  );

  it('answers atomicLoad with the word and writes the word back unchanged', async () => {
    const r = await resolved(build(atomicSource('u32', 'atomicLoad(cell)')), [0, 0, 0], 7);
    expect([0, 1, 2, 3].map((i) => r.controls[0]![i * 4 + 1])).toEqual([7, 7, 7, 7]);
    expect(r.memoryWrites.map((w) => w.data[0])).toEqual([7]);
  });

  it('writes the resolved words back before the draw of the next pass, and after the pass that asked', async () => {
    const r = await resolved(build(atomicSource('u32', 'atomicAdd(cell, 1)')), [0, 1, 0], 10);
    const slices = r.p.slices;
    expect(r.memoryWrites).toHaveLength(1);
    expect(r.memoryWrites[0]!.data[0]).toBe(14);
    expect(r.memoryWrites[0]!.at).toBeGreaterThan(r.drawAt[slices - 1]!);
    expect(r.memoryWrites[0]!.at).toBeLessThan(r.drawAt[slices]!);
    expect([0, 1, 2, 3].map((i) => r.controls[0]![i * 4 + 1])).toEqual([10, 11, 12, 13]);
  });

  it('runs the next pass with every invocation and no control texels when no one waits on a result', async () => {
    const r = await resolved(build(atomicSource('u32', 'atomicAdd(cell, 1)', false)), [0, 1, 0], 0);
    expect(r.controls).toEqual([]);
    expect(r.flags).toEqual([FIRST_PASS | ALL_RUN, ALL_RUN]);
    expect(r.memoryWrites.map((w) => w.data[0])).toEqual([4]);
  });
});

describe('the barrier flow of the WebGL2 executor', () => {
  const run = async (
    groups: number,
    record: (read: number, i: number, p: GlComputeProgram) => number,
  ) => {
    const p = build(BARRIER);
    const context = readbackGl({
      program: p,
      invocations: 4 * groups,
      record: (read, i) => ({ pc: record(read, i, p) }),
    });
    const report = await runGlCompute(context.gl, p, {
      workgroups: [groups, 1, 1],
      memory: { out: new Uint32Array(4 * groups) },
    });
    return { report, ...summary(p, context) };
  };
  const middle = (p: GlComputeProgram): number =>
    [1, 2, 3, 4, 5, 6, 7, 8].find((pc) => pc !== p.done && p.cuts[pc] === undefined)!;

  it('keeps the invocations that wait at a barrier out of the passes that run before it opens', async () => {
    const r = await run(1, (read, i, p) => {
      if (read === 0) return i < 2 ? cutOf(p, 'barrier') : middle(p);
      return read === 1 ? cutOf(p, 'barrier') : p.done;
    });
    expect(r.report).toEqual({ passes: 3, barrierPhases: 1 });
    expect(r.controls).toHaveLength(1);
    expect([0, 1, 2, 3].map((i) => r.controls[0]![i * 4])).toEqual([0, 0, 1, 1]);
    expect(r.flags).toEqual([FIRST_PASS | ALL_RUN, 0, ALL_RUN]);
  });

  it('runs only the workgroups that are not finished once a barrier opens', async () => {
    const r = await run(2, (read, i, p) => (read === 0 && i < 4 ? cutOf(p, 'barrier') : p.done));
    expect(r.report).toEqual({ passes: 2, barrierPhases: 1 });
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((i) => r.controls[0]![i * 4])).toEqual([
      1, 1, 1, 1, 0, 0, 0, 0,
    ]);
    expect(r.flags).toEqual([FIRST_PASS | ALL_RUN, 0]);
  });
});
