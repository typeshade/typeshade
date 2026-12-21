// Verifies: Rule 11.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { dispatchCompute } from '../debug/dispatch.js';
import type { CpuValue } from '../cpu-runtime.js';
import { runGlModel } from './gl-model.js';

type Pair = readonly [number, number];
type Fn = 'atomicStoreMax' | 'atomicStoreMin';
const WORD = 4294967295;

const source = (fn: Fn, loop = false): string => `"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
declare const ops: storage<array<vec2u>>;
@compute([4])
export function main(g: builtin<"global_invocation_id">): void {
  ${
    loop
      ? `for (let i = 0; i < 3; i++) {
    ${fn}(vis[g.x % 2], ops[(g.x + u32(i)) % 4]);
  }`
      : `${fn}(vis[g.x % 2], ops[g.x]);`
  }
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

function bindings(start: Pair, ops: readonly Pair[]): Record<string, CpuValue> {
  return {
    vis: [[...start], [...start]] as unknown as CpuValue,
    ops: ops.map((p) => [...p]) as unknown as CpuValue,
  };
}

function run(fn: Fn, start: Pair, ops: readonly Pair[], loop = false) {
  const m = bothTake(source(fn, loop)).result.module;
  const oracle = bindings(start, ops);
  dispatchCompute(m, 'main', 1, oracle, { precision: 'f32' });
  const model = bindings(start, ops);
  const report = runGlModel(m, 'main', 1, model);
  return { oracle, model, report };
}

describe('the pass program of an atomic<vec2u> leaves the memory of the oracle (change 0194, milestone c)', () => {
  for (const fn of ['atomicStoreMax', 'atomicStoreMin'] as const) {
    it.each(TABLE)(`${fn}: %s`, (_, start, operand) => {
      const ops: Pair[] = [operand, [3, 3], operand, [1, 0]];
      const r = run(fn, start, ops);
      expect(r.model).toEqual(r.oracle);
      expect((r.model['vis'] as unknown as Pair[])[0]).toEqual(fold(fn, start, [ops[0]!, ops[2]!]));
    });

    it(`${fn}: a request in a loop is not refused and runs one pass for each iteration`, () => {
      const ops: Pair[] = [
        [4, 1],
        [WORD, 0],
        [0, 2],
        [9, 1],
      ];
      const r = run(fn, [7, 1], ops, true);
      expect(r.model).toEqual(r.oracle);
      expect(r.report.passes).toBeGreaterThan(3);
    });

    it(`${fn}: the result does not depend on the order of the invocations`, () => {
      const ops: Pair[] = [
        [4, 1],
        [WORD, 0],
        [0, 2],
        [9, 1],
      ];
      const elements = (b: Record<string, CpuValue>): Pair[] => b['vis'] as unknown as Pair[];
      const forward = elements(run(fn, [7, 1], ops).model);
      const permuted = elements(run(fn, [7, 1], [ops[2]!, ops[3]!, ops[0]!, ops[1]!]).model);
      expect(forward[0]).toEqual(fold(fn, [7, 1], [ops[0]!, ops[2]!]));
      expect(forward[1]).toEqual(fold(fn, [7, 1], [ops[1]!, ops[3]!]));
      expect(permuted[0]).toEqual(forward[0]);
      expect(permuted[1]).toEqual(forward[1]);
    });
  }
});
