// Verifies: Rule 11.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { buildGlCompute, type GlComputeProgram } from './passes/gl-compute.js';
import { runGlCompute } from './gl-compute.js';
import { readbackGl } from './testing/readback-gl.js';

type Pair = readonly [number, number];
type Fn = 'atomicStoreMax' | 'atomicStoreMin';
const WORD = 4294967295;

const source = (fn: Fn): string => `"use typeshade";
declare const best: storage<atomic<vec2u>, "read_write">;
declare const ops: storage<array<vec2u>>;
@compute([4]) export function main(li: builtin<"local_invocation_index">) {
  ${fn}(best, ops[li]);
}
`;

const key = (p: Pair): bigint => (BigInt(p[1]) << 32n) | BigInt(p[0]);
const fold = (fn: Fn, start: Pair, ops: readonly Pair[]): Pair => {
  let best = start;
  for (const op of ops)
    if (fn === 'atomicStoreMax' ? key(op) > key(best) : key(op) < key(best)) best = op;
  return best;
};

const TABLE: readonly (readonly [string, Pair, Pair])[] = [
  ['high words differ, low words equal', [5, 1], [5, 2]],
  ['high words differ, low words equal, reversed', [5, 2], [5, 1]],
  ['high words equal, low words differ', [1, 7], [2, 7]],
  ['high words equal, low words differ, reversed', [2, 7], [1, 7]],
  ['the larger high word has the smaller low word', [WORD, 1], [0, 2]],
  ['the smaller high word has the larger low word', [0, 2], [WORD, 1]],
  ['equal words', [9, 9], [9, 9]],
  ['zero and the largest value', [0, 0], [WORD, WORD]],
  ['the largest value and zero', [WORD, WORD], [0, 0]],
  ['the sign bit of each word', [0x80000000, 0], [0, 0x80000000]],
];

const build = (fn: Fn): GlComputeProgram =>
  buildGlCompute(bothTake(source(fn)).result.module, 'main');

async function resolve(fn: Fn, start: Pair, operands: readonly Pair[]) {
  const p = build(fn);
  const at = Number(Object.keys(p.cuts).find((k) => p.cuts[Number(k)] === 'atomic'));
  const best = p.roots.findIndex((r) => r.name === 'best');
  const context = readbackGl({
    program: p,
    invocations: 4,
    record: (read, i) =>
      read === 0 ? { pc: at, request: [0, operands[i]![0], operands[i]![1]] } : { pc: p.done },
    memory: (root) => (root === best ? Uint32Array.of(...start) : new Uint32Array(0)),
  });
  await runGlCompute(context.gl, p, {
    workgroups: [1, 1, 1],
    memory: { best: Uint32Array.of(...start), ops: new Uint32Array(8) },
  });
  const redInteger = context.constants('RED_INTEGER');
  const writes = context.calls
    .filter((c) => c[0] === 'texSubImage3D' && c[9] === redInteger && c[11] instanceof Uint32Array)
    .map((c) => c[11] as Uint32Array);
  return { p, written: writes.map((w) => [w[0]!, w[1]!] as Pair) };
}

describe('the resolve of an atomic<vec2u> request in the WebGL2 executor (change 0194, milestone c)', () => {
  it('builds a pass program whose request is the element word and the two words of the operand', () => {
    const p = build('atomicStoreMax');
    const rq = Object.values(p.requests);
    expect(rq).toHaveLength(1);
    expect(rq[0]).toMatchObject({ fn: 'atomicStoreMax', elem: 'vec2u', pair: false });
    expect(rq[0]!.result).toBeUndefined();
  });

  for (const fn of ['atomicStoreMax', 'atomicStoreMin'] as const)
    it.each(TABLE)(`${fn}: %s`, async (_, start, operand) => {
      const operands: Pair[] = [operand, [3, 3], operand, [1, 0]];
      const r = await resolve(fn, start, operands);
      expect(r.written).toEqual([fold(fn, start, operands)]);
    });

  it('gives one result for each order of the requests', async () => {
    const operands: Pair[] = [
      [4, 1],
      [WORD, 0],
      [0, 2],
      [9, 1],
    ];
    for (const fn of ['atomicStoreMax', 'atomicStoreMin'] as const) {
      const forward = await resolve(fn, [7, 1], operands);
      const reversed = await resolve(fn, [7, 1], [...operands].reverse());
      expect(reversed.written).toEqual(forward.written);
      expect(forward.written).toEqual([fold(fn, [7, 1], operands)]);
    }
  });
});
