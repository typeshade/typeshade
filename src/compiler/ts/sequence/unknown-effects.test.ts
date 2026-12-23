// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { arrayT, f32T, voidT } from '../../../core/ir/types.js';
import { parseSourceFile } from '../program/source-file.js';
import { sequenceEffects } from '../sequence.js';

const lit: Expr = { op: 'lit', type: f32T, value: 1 };
const list = arrayT(f32T, 2);
const made: Expr = { op: 'construct', type: list, args: [lit, lit] };
const v: Expr = { op: 'varref', type: list, name: 'v' };

const func = (name: string, body: Stmt[], params: FuncDecl['params'] = []): FuncDecl => ({
  name,
  params,
  ret: voidT,
  body,
});
const writer = func(
  'writer',
  [
    {
      s: 'assign',
      target: { op: 'index', type: f32T, base: { op: 'param', type: list, name: 'p' }, idx: lit },
      expr: lit,
    },
  ],
  [{ name: 'p', type: list, mode: 'inout' }],
);

const n: Expr = { op: 'varref', type: f32T, name: 'n' };
const at = (base: Expr): Expr => ({ op: 'index', type: f32T, base, idx: lit });
const calls = (fn: string, args: Expr[], declRef?: FuncDecl): Expr => ({
  op: 'call',
  type: f32T,
  fn,
  args,
  ...(declRef ? { declRef } : {}),
});

function orderOf(right: Expr, more: readonly FuncDecl[] = []): readonly string[] {
  const sum: Expr = { op: 'binop', type: f32T, bop: '+', a: n, b: right };
  const f = func('f', [{ s: 'return', expr: sum }]);
  const m: ModuleDecl = { consts: [], structs: [], bindings: [], funcs: [writer, ...more, f] };
  sequenceEffects(m, parseSourceFile('a.ts', ''), []);
  return f.body.map((s) => (s.s === 'let' ? `let ${s.expr.op}` : s.s));
}

const HELD = ['let varref', 'let call', 'return'];

describe('a call whose effect is not known counts as a write of everything', () => {
  const holding = (s: Stmt): FuncDecl => func('g', [s]);
  const inG = (s: Stmt): [Expr, FuncDecl[]] => {
    const g = holding(s);
    return [calls('g', [], g), [g]];
  };
  const run = (expr: Expr): Stmt => ({ s: 'call', expr });

  const CASES: readonly (readonly [string, Expr, FuncDecl[]?])[] = [
    ['a function that the module does not hold', calls('ghost', [], writer)],
    ['a builtin that no table lists', calls('ghost', [])],
    ['a written parameter that takes a value with no name', calls('writer', [made], writer)],
    ['an atomic of a place with no name', calls('atomicAdd', [made, lit])],
    ['a function that calls one', ...inG(run(calls('ghost', [])))],
    [
      'a function that calls one in a branch',
      ...inG({ s: 'if', arms: [{ cond: lit, body: [run(calls('ghost', []))] }] }),
    ],
    [
      'a function that stores to a place with no name',
      ...inG({ s: 'assign', target: at(made), expr: lit }),
    ],
    ['a function with raw text', ...inG({ s: 'raw', wgsl: 'x();', glsl: 'x();' })],
  ];
  for (const [label, right, more] of CASES)
    it(`${label}: the read left of it runs first`, () => {
      expect(orderOf(right, more)).toEqual(HELD);
    });

  it('follows a chain of calls, whatever the order of the functions', () => {
    const low = func('low', [run(calls('ghost', []))]);
    const high = func('high', [run(calls('low', [], low))]);
    for (const more of [
      [low, high],
      [high, low],
    ])
      expect(orderOf(calls('high', [], high), more)).toEqual(HELD);
  });
});

describe('a call whose effect is known holds only what it writes', () => {
  it('leaves a read of another variable in place', () => {
    expect(orderOf(calls('writer', [v], writer))).toEqual(['let call', 'return']);
  });

  it('leaves an expression with no write as it is', () => {
    for (const id of ['abs', 'console.log', 'check.cast', '__f64Lo', 'atomicLoad'])
      expect(orderOf(calls(id, [v]))).toEqual(['return']);
  });
});
