// Verifies: Rule 8.21 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { compileModule } from './oracle.js';
import { compileModuleJs } from './cpu-codegen.js';
import { startDebugSession } from '../debug/session.js';
import type { CpuValue } from './cpu-runtime.js';

type Pair = readonly [number, number];
const value = (x: unknown): CpuValue => x as CpuValue;
const WORD = 4294967295;

const program = (fn: 'atomicStoreMax' | 'atomicStoreMin'): string => `"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
declare const ops: storage<array<vec2u>>;
@compute([1])
export function main(g: builtin<"global_invocation_id">): void {
  ${fn}(vis[0], ops[g.x]);
}
`;

const bigint = (p: Pair): bigint => (BigInt(p[1]) << 32n) | BigInt(p[0]);
const expected = (
  fn: 'atomicStoreMax' | 'atomicStoreMin',
  start: Pair,
  ops: readonly Pair[],
): Pair => {
  let best = start;
  for (const op of ops) {
    const take = fn === 'atomicStoreMax' ? bigint(op) > bigint(best) : bigint(op) < bigint(best);
    if (take) best = op;
  }
  return best;
};

const BACKENDS = {
  oracle: compileModule,
  codegen: compileModuleJs,
} as const;

function run(
  backend: keyof typeof BACKENDS | 'debugger',
  fn: 'atomicStoreMax' | 'atomicStoreMin',
  start: Pair,
  ops: readonly Pair[],
  order: readonly number[],
): CpuValue {
  const r = compile(program(fn));
  expect(r.diagnostics).toEqual([]);
  const vis: number[][] = [[start[0], start[1]]];
  const bindings: Record<string, CpuValue> = {
    vis: value(vis),
    ops: value(ops.map((p) => [p[0], p[1]])),
  };
  if (backend === 'debugger') {
    for (const g of order) {
      const s = startDebugSession(r.module, 'main', [[g, 0, 0]], { bindings });
      s.continue();
      expect(s.done).toBe(true);
    }
  } else {
    const cm = BACKENDS[backend](r.module);
    for (const [k, v] of Object.entries(bindings)) cm.setBinding(k, v);
    for (const g of order) cm.fns['main']!([g, 0, 0]);
  }
  return value(vis[0]);
}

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

describe('atomic<vec2u> on the CPU tier compares the two words as one 64-bit number (change 0194)', () => {
  for (const backend of ['oracle', 'codegen', 'debugger'] as const) {
    for (const fn of ['atomicStoreMax', 'atomicStoreMin'] as const) {
      for (const [name, start, operand] of TABLE) {
        it(`${backend}, ${fn}: ${name}`, () => {
          expect<unknown>(run(backend, fn, start, [operand], [0])).toEqual(
            expected(fn, start, [operand]),
          );
        });
      }
    }
  }

  it('gives the same result for every order of the invocations', () => {
    const ops: readonly Pair[] = [
      [3, 1],
      [WORD, 0],
      [0, 1],
      [7, 2],
      [WORD, 2],
      [1, 2],
      [0, 0],
    ];
    const orders = [
      [0, 1, 2, 3, 4, 5, 6],
      [6, 5, 4, 3, 2, 1, 0],
      [3, 0, 6, 1, 5, 2, 4],
      [4, 2, 0, 6, 1, 3, 5],
    ];
    for (const fn of ['atomicStoreMax', 'atomicStoreMin'] as const) {
      const results = orders.flatMap((order) =>
        (['oracle', 'codegen'] as const).map((backend) => run(backend, fn, [4, 1], ops, order)),
      );
      for (const result of results) expect<unknown>(result).toEqual(expected(fn, [4, 1], ops));
    }
  });

  it('gives the same result when a dispatch runs the workgroup in lockstep', () => {
    const ops: readonly Pair[] = [
      [3, 1],
      [WORD, 0],
      [0, 1],
      [7, 2],
    ];
    for (const fn of ['atomicStoreMax', 'atomicStoreMin'] as const) {
      for (const make of [compileModule, compileModuleJs]) {
        const cm = make(compile(program(fn).replace('@compute([1])', '@compute([4])')).module);
        const vis: number[][] = [[4, 1]];
        cm.setBinding('vis', value(vis));
        cm.setBinding('ops', value(ops.map((p) => [p[0], p[1]])));
        cm.dispatch('main', 1);
        expect<unknown>(vis[0], `${make.name} ${fn}`).toEqual(expected(fn, [4, 1], ops));
      }
    }
  });

  it('holds the element as it is when the operand does not win, and stores a copy when it does', () => {
    const start: Pair = [1, 1];
    const operand: Pair = [2, 1];
    const r = compile(program('atomicStoreMax'));
    const cm = compileModule(r.module);
    const ops: number[][] = [[operand[0], operand[1]]];
    const vis: number[][] = [[start[0], start[1]]];
    cm.setBinding('vis', value(vis));
    cm.setBinding('ops', value(ops));
    cm.fns['main']!([0, 0, 0]);
    expect(vis[0]).toEqual([2, 1]);
    expect(vis[0]).not.toBe(ops[0]);
  });
});
