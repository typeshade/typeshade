import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../cpu-codegen.js';
import {
  boolT,
  f32T,
  f64T,
  i32T,
  vec2bT,
  vec2f64T,
  type Expr,
  type ModuleDecl,
  type ShaderType,
} from '../../ir/index.js';
import { fromWords, mat64, vec64 } from '../../testing/f64-forms/form.js';
import { callsIn } from '../../testing/f64-forms/library.js';
import { fp64Lower } from '../fp64-lower.js';

const COUNT: Expr = { op: 'varref', type: f64T, name: 'count' };
const literalF64 = (value: number): Expr => ({ op: 'lit', type: f64T, value });
const ONE = literalF64(1);
const literalI32 = (value: number): Expr => ({ op: 'lit', type: i32T, value });
const next: Expr = { op: 'call', type: f64T, fn: 'next', args: [] };
const pair: Expr = { op: 'call', type: vec2f64T, fn: 'pair', args: [] };
const at: Expr = { op: 'call', type: i32T, fn: 'at', args: [] };
const single: Expr = { op: 'call', type: f32T, fn: 'single', args: [] };
const OPERANDS = new Set(['next', 'pair', 'at', 'single']);
const construct = (type: ShaderType, args: Expr[]): Expr => ({ op: 'construct', type, args });
const lane = (field: string, type: ShaderType, base: Expr = pair): Expr => ({
  op: 'member',
  type,
  base,
  field,
});
const converted: Expr = { op: 'call', type: f64T, fn: 'f64', args: [single] };
const conversions = construct(vec2f64T, [converted, converted]);
const eitherLane: Expr = {
  op: 'construct',
  type: vec2bT,
  args: [
    { op: 'lit', type: boolT, value: true },
    { op: 'lit', type: boolT, value: false },
  ],
};

const FORMS: Readonly<Record<string, Expr>> = {
  'a vector of scalars': construct(vec2f64T, [next, next]),
  'a vector of a vector and scalars': construct(vec64(4), [pair, next, next]),
  'a splat': construct(vec64(3), [next]),
  'a scalar beside a vector': { op: 'binop', type: vec2f64T, bop: '*', a: pair, b: next },
  'a matrix of scalars': construct(mat64(2, 2), [next, next, next, next]),
  'a matrix of vectors': construct(mat64(2, 2), [pair, pair]),
  'a negated vector': { op: 'unop', type: vec2f64T, a: pair },
  'a lane': lane('y', f64T),
  'a lane of a vector of conversions': lane('y', f64T, conversions),
  'a swizzle': lane('yx', vec2f64T),
  'a swizzle of a vector of conversions': lane('yx', vec2f64T, conversions),
  'a lane of a vector of conversions, twice': lane('yy', vec2f64T, conversions),
  'a lane at an index': { op: 'index', type: f64T, base: pair, idx: literalI32(1) },
  'a lane at an index of its own': { op: 'index', type: f64T, base: pair, idx: at },
  'a choice for each lane': {
    op: 'select',
    type: vec2f64T,
    cond: eitherLane,
    ifTrue: pair,
    ifFalse: construct(vec2f64T, [ONE, ONE]),
  },
};

function moduleOf(value: Expr, { writes }: { readonly writes: boolean }): ModuleDecl {
  const count = { s: 'assignOp' as const, bop: '+' as const, target: COUNT, expr: ONE };
  const counted = writes ? [count] : [];
  const params: ModuleDecl['funcs'][number]['params'] = [];
  const returned = (expr: Expr) => ({ s: 'return' as const, expr });
  return {
    consts: [],
    structs: [],
    bindings: [],
    vars: [{ name: 'count', space: 'private', type: f64T, init: literalF64(0) }],
    funcs: [
      { name: 'next', params, ret: f64T, body: [...counted, returned(COUNT)] },
      {
        name: 'pair',
        params,
        ret: vec2f64T,
        body: [...counted, returned(construct(vec2f64T, [COUNT, literalF64(100)]))],
      },
      { name: 'at', params, ret: i32T, body: [...counted, returned(literalI32(0))] },
      {
        name: 'single',
        params,
        ret: f32T,
        body: [...counted, returned({ op: 'call', type: f32T, fn: 'f32', args: [COUNT] })],
      },
      { name: 'value', params, ret: value.type, body: [returned(value)] },
      { name: 'counted', params, ret: f64T, body: [returned(COUNT)] },
    ],
  };
}

describe('an f64 operand that a function computes', () => {
  it.each(Object.entries(FORMS))('is written once in %s', (_, value) => {
    const written = moduleOf(value, { writes: false });
    const [source, lowered] = [written, fp64Lower(written)].map((m) =>
      callsIn(m.funcs.find((f) => f.name === 'value')!)
        .filter((fn) => OPERANDS.has(fn))
        .sort(),
    );
    expect(lowered).toEqual(source);
  });
});

describe('an f64 operand that writes', () => {
  it.each(Object.entries(FORMS))('is evaluated once in %s', (_, value) => {
    const source = moduleOf(value, { writes: true });
    const plain = compileModuleJs(source).fns;
    const lowered = compileModuleJs(fp64Lower(source), { precision: 'f32' }).fns;
    const expected = [plain.value!()].flat().map(Number);
    expect(fromWords(value.type, lowered.value!())).toEqual(expected);
    expect(fromWords(f64T, lowered.counted!())).toEqual([Number(plain.counted!())]);
  });
});
