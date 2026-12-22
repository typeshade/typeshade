import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { emitGlslEntries } from './backends/glsl.js';
import { i32, matchExpr, u32, type Node } from './ir/node.js';
import type { Expr, ModuleDecl, Stmt } from './ir/nodes.js';
import { i32T, u32T } from './ir/types.js';
import { ValidationError, validate } from './passes/validate.js';
import { reflect } from './reflect.js';
import { replaceScrutinee } from './testing/match-expr-fixtures.js';

const VALID = compile(`"use typeshade";
interface Color { c: location<0, vec4>; }
@fragment export function fs(p: builtin<"position">): Color { return { c: p }; }
`).module;

describe('the GLSL names of reflect() and a refusal of validate()', () => {
  it('a module that validate() rejects as authored reflects with no GLSL name', () => {
    const m: ModuleDecl = { ...VALID, funcs: [...VALID.funcs, ...VALID.funcs] };
    expect(() => emitGlslEntries(m, [{ stage: 'fragment' }])).not.toThrow();
    const entry = reflect(m).entries[0]!;
    expect(entry.io.outputs.every((o) => o.emittedGlsl === undefined)).toBe(true);
  });

  it('a module that is invalid only outside the closure of its entry does not throw in reflect()', () => {
    const helper = { name: 'h', params: [], ret: { kind: 'void' as const }, body: [] };
    const m: ModuleDecl = { ...VALID, funcs: [...VALID.funcs, helper, helper] };
    expect(() => validate(m)).toThrow(ValidationError);
    expect(() => reflect(m)).not.toThrow();
  });

  it('a ValidationError of a lowering pass on a module that validates is not hidden', () => {
    const failing = {
      name: 'throws',
      transformIR: (): ModuleDecl => {
        throw new ValidationError([]);
      },
    };
    expect(() => emitGlslEntries(VALID, [{ stage: 'fragment' }], { plugins: [failing] })).toThrow(
      ValidationError,
    );
  });
});

const HEADER_REFUSAL =
  'typeshade: matchExpr in a for-loop header (init/cond/update) is not lowerable — hoisting evaluates it once instead of per-iteration. Compute it into a var inside the loop body (or before the loop if truly invariant).';

const picked = (): Expr =>
  replaceScrutinee(
    matchExpr(
      u32(0) as Node<'u32'>,
      [
        [0, i32(10)],
        [1, i32(20)],
      ],
      i32(99),
    ).expr,
    { op: 'lit', type: u32T, value: 0 },
  );

const counter = (name: string): Expr => ({ op: 'varref', type: i32T, name });

const loopWithUpdate = (update: Stmt): Stmt => ({
  s: 'for',
  init: { s: 'var', name: 'k', type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
  cond: {
    op: 'compare',
    type: { kind: 'scalar', scalar: 'bool' },
    cop: '<',
    a: counter('k'),
    b: { op: 'lit', type: i32T, value: 3 },
  },
  update,
  body: [],
});

const withLoop = (m: ModuleDecl, loop: Stmt): ModuleDecl => ({
  ...m,
  funcs: m.funcs.map((f) => (f.name === 'fs' ? { ...f, body: [loop, ...f.body] } : f)),
});

describe('reflect() runs the emit path (a recorded cost of change 0175)', () => {
  it('throws the plain Error of a lowering that refuses, where it returned before', () => {
    const m = withLoop(
      VALID,
      loopWithUpdate({ s: 'assign', target: counter('k'), expr: picked() }),
    );
    expect(() => reflect(m)).toThrow(HEADER_REFUSAL);
  });
});
