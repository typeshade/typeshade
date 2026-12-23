import { describe, expect, it } from 'bun:test';
import {
  f32T,
  f64T,
  i32T,
  vec2f64T,
  type Expr,
  type FuncDecl,
  type ModuleDecl,
  type ShaderType,
  type Stmt,
} from '../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { fp64Lower } from '../fp64-lower.js';

const param = (name: string, type: ShaderType): Expr => ({ op: 'param', type, name });
const named = (name: string, type: ShaderType = f64T): Expr => ({ op: 'varref', type, name });
const literal = (value: number): Expr => ({ op: 'lit', type: f64T, value });
const call = (fn: string, ...args: Expr[]): Expr => ({ op: 'call', type: f64T, fn, args });
const binop = (a: Expr, bop: '+' | '-' | '*' | '/', b: Expr): Expr => ({
  op: 'binop',
  type: a.type,
  bop,
  a,
  b,
});
const pair = (...args: Expr[]): Expr => ({ op: 'construct', type: vec2f64T, args });
const lane = (base: Expr, field: string): Expr => ({ op: 'member', type: f64T, base, field });

const A = param('a', f64T);
const B = param('b', f64T);
const V = param('v', vec2f64T);
const T = param('t', f32T);
const SUM = binop(A, '+', B);
const X = named('x');
const P = named('p', vec2f64T);

const bound = (expr: Expr, name = 'x'): Stmt => ({ s: 'let', name, expr });
const variable = (init: Expr | undefined, name = 'x', type: ShaderType = f64T): Stmt =>
  init === undefined ? { s: 'var', name, type } : { s: 'var', name, type, init };
const assign = (target: Expr, expr: Expr): Stmt => ({ s: 'assign', target, expr });
const update = (target: Expr, bop: '-' | '*', expr: Expr): Stmt => ({
  s: 'assignOp',
  target,
  bop,
  expr,
});
const literalI32 = (value: number): Expr => ({ op: 'lit', type: i32T, value });
const handsOn = (name: string): FuncDecl => ({
  name,
  params: [{ name: 'a', type: f64T }],
  ret: f64T,
  body: [{ s: 'return', expr: param('a', f64T) }],
});
const OWN = handsOn('log10');
const OWN_ROOT = handsOn('sqrt');
const loop = (...body: Stmt[]): Stmt => ({
  s: 'for',
  init: { s: 'var', name: 'i', type: i32T, init: literalI32(0) },
  cond: {
    op: 'compare',
    type: { kind: 'scalar', scalar: 'bool' },
    cop: '<',
    a: named('i', i32T),
    b: literalI32(4),
  },
  update: { s: 'assignOp', target: named('i', i32T), bop: '+', expr: literalI32(1) },
  body,
});

function renormalisations(before: readonly Stmt[], operand: Expr): number {
  const less = binop(operand, '-', literal(1));
  const m: ModuleDecl = {
    consts: [],
    structs: [],
    bindings: [],
    vars: [{ name: 'kept', space: 'private', type: f64T }],
    funcs: [
      {
        name: 'k',
        params: [
          { name: 'a', type: f64T },
          { name: 'b', type: f64T },
          { name: 'v', type: vec2f64T },
          { name: 't', type: f32T },
        ],
        ret: f64T,
        body: [...before, { s: 'return', expr: less }],
      },
      {
        name: 'loads',
        params: [{ name: 'into', type: f64T, mode: 'inout' }],
        ret: f64T,
        body: [assign(param('into', f64T), named('kept')), { s: 'return', expr: literal(0) }],
      },
      OWN,
      OWN_ROOT,
    ],
  };
  const [k] = fp64Lower(m).funcs;
  let count = 0;
  const visit = (e: Expr): void => {
    if (e.op === 'call' && e.fn === 'df64_settle') count++;
  };
  for (const s of k!.body) eachStmtExpr(s, (e) => eachExpr(e, visit));
  return count;
}

const COMPUTED: Readonly<Record<string, readonly [Stmt[], Expr]>> = {
  'a sum': [[], SUM],
  'a sum with a name': [[bound(SUM)], X],
  'a name of that name': [[bound(SUM), bound(X, 'y')], named('y')],
  'a variable that takes only computed values': [
    [variable(SUM), loop(update(X, '-', binop(A, '*', B)))],
    X,
  ],
  'a variable that starts at zero': [[variable(undefined), loop(assign(X, SUM))], X],
  'an f32 beside it': [[], T],
  'a converted f32': [[], call('f64', T)],
  'a written number that an f32 holds': [[], literal(0.5)],
  'the larger of two sums': [[], call('max', SUM, binop(A, '*', B))],
  'a doubled sum': [[], binop(SUM, '*', literal(2))],
  'a lane of a vector of sums': [[bound(pair(SUM, SUM), 'p')], lane(P, 'y')],
  'the root of an argument': [[], call('sqrt', A)],
};

const LOADED: Readonly<Record<string, readonly [Stmt[], Expr]>> = {
  'an argument': [[], A],
  'an argument with a name': [[bound(A)], X],
  'a variable that takes an argument once': [[variable(SUM), loop(assign(X, B))], X],
  'a variable that takes a loaded name': [
    [variable(SUM), variable(B, 'y'), loop(assign(X, named('y')))],
    X,
  ],
  'a variable that a call writes': [[variable(SUM), bound(call('loads', X), 'ignored')], X],
  'a variable of the module': [[], named('kept')],
  'a written number that needs two words': [[], literal(0.1)],
  'the larger of an argument and a sum': [[], call('max', A, SUM)],
  'the size of an argument': [[], call('abs', A)],
  'a doubled argument': [[], binop(A, '*', literal(2))],
  'a halved argument': [[], binop(A, '/', literal(2))],
  'a negated argument': [[], { op: 'unop', type: f64T, a: A }],
  'a lane of an argument': [[], lane(V, 'x')],
  'a lane of a vector that holds an argument': [[bound(pair(SUM, A), 'p')], lane(P, 'x')],
  'a vector whose lane takes an argument': [
    [variable(pair(SUM, SUM), 'p', vec2f64T), assign(lane(P, 'x'), A)],
    lane(P, 'y'),
  ],
  'what a function of the module returns': [[variable(SUM, 'y')], call('loads', named('y'))],
  'what a function named as a Math member returns': [[], call('log10', SUM)],
  'what a function named as a builtin returns': [
    [],
    { op: 'call', type: f64T, fn: 'sqrt', args: [SUM], declRef: OWN_ROOT },
  ],
};

describe('before a subtraction, the low word', () => {
  it.each(Object.entries(COMPUTED))('of %s is left as it is', (_what, [before, operand]) => {
    expect(renormalisations(before, operand)).toBe(0);
  });

  it.each(Object.entries(LOADED))('of %s is computed again', (_what, [before, operand]) => {
    expect(renormalisations(before, operand)).toBe(1);
  });
});
