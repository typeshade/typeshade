// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { arrayT, f32T, voidT } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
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
const call = (fn: string, args: Expr[], declRef?: FuncDecl): Stmt => ({
  s: 'call',
  expr: { op: 'call', type: voidT, fn, args, ...(declRef ? { declRef } : {}) },
});

const order = (body: Stmt[], failed = false): (() => void) => {
  const m: ModuleDecl = {
    consts: [],
    structs: [],
    bindings: [],
    funcs: [writer, func('f', body)],
  };
  const file = parseSourceFile('a.ts', '');
  const found = failed ? [makeDiagnostic(file, undefined, 'x', TS_CODES.UNSUPPORTED)] : [];
  return () => sequenceEffects(m, file, found);
};

const atomic = (at: Expr): Stmt => ({
  s: 'call',
  expr: { op: 'call', type: f32T, fn: 'atomicAdd', args: [at, lit] },
});

describe('an effect that the order of a statement cannot know stops the compiler', () => {
  const REFUSED: readonly (readonly [string, Stmt, string])[] = [
    [
      'a call of a function that the module does not hold',
      call('ghost', [], writer),
      '"ghost" is no function of the module and no builtin',
    ],
    [
      'a call of a builtin that no table lists',
      call('ghost', []),
      '"ghost" is no function of the module and no builtin',
    ],
    [
      'a parameter that is written, given a value with no name',
      call('writer', [made], writer),
      '"writer" writes a place with no name',
    ],
    ['an atomic of a place with no name', atomic(made), '"atomicAdd" writes a place with no name'],
    [
      'an assignment to a place with no name',
      { s: 'assign', target: { op: 'index', type: f32T, base: made, idx: lit }, expr: lit },
      'an assignment writes a place with no name',
    ],
    ['raw text', { s: 'raw', wgsl: 'x();', glsl: 'x();' }, 'a raw statement may write anything'],
  ];
  for (const [label, s, why] of REFUSED) {
    const sentence = `typeshade: in "f", ${why}, so its effect is not known.`;
    it(label, () => {
      expect(order([s])).toThrow(sentence);
    });
    it(`${label}, in an arm`, () => {
      const each: Stmt = { s: 'if', arms: [{ cond: lit, body: [s] }] };
      expect(order([each])).toThrow(sentence);
    });
  }

  it('takes a named place', () => {
    expect(order([call('writer', [v], writer), atomic(v)])).not.toThrow();
  });

  it('leaves a program with an error to its diagnostics', () => {
    expect(order([call('ghost', [])], true)).not.toThrow();
  });
});
