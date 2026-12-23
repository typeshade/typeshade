import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../testing/both-halves.js';
import { emitExpr, withDeclaredFns, type ParenMode } from './emit.js';
import type { Backend } from './backend.js';
import { glslEs300Backend } from './backends/glsl.js';
import { wgslBackend } from './backends/wgsl.js';
import {
  f32T,
  i32T,
  u32T,
  vec3fT,
  vec3iT,
  type Expr,
  type ModuleDecl,
  type ShaderType,
} from './ir/index.js';

type Side = 'left' | 'right';

function chain(depth: number, bop: string, type: ShaderType, side: Side): Expr {
  const leaf = (value: number): Expr => ({ op: 'lit', type, value });
  let e = leaf(1);
  for (let i = 0; i < depth; i++) {
    const [a, b] = side === 'left' ? [e, leaf(2)] : [leaf(2), e];
    e = { op: 'binop', type, bop, a, b } as Expr;
  }
  return e;
}

function nested(depth: number, wrap: (e: Expr) => Expr): Expr {
  let e: Expr = { op: 'lit', type: f32T, value: 1 };
  for (let i = 0; i < depth; i++) e = wrap(e);
  return e;
}

const vectorOf = (type: ShaderType, e: Expr): Expr =>
  ({ op: 'construct', type, args: [e] }) as Expr;
const callOf = (fn: string, e: Expr): Expr => ({ op: 'call', type: f32T, fn, args: [e] }) as Expr;

const LIST: ShaderType = { kind: 'array', elem: f32T, size: 4 };
const DECLARES_BUMP: ModuleDecl = {
  consts: [],
  structs: [],
  bindings: [],
  funcs: [
    { name: 'bump', params: [{ name: 'x', type: f32T, mode: 'inout' }], ret: i32T, body: [] },
  ],
};
const elementAt = (idx: Expr): Expr =>
  ({ op: 'index', type: f32T, base: { op: 'varref', type: LIST, name: 'a' }, idx }) as Expr;

const WRAPS: readonly (readonly [string, (e: Expr) => Expr])[] = [
  ['vec3f', (e) => callOf('length', vectorOf(vec3fT, e))],
  ['vec3i of a float', (e) => callOf('length', vectorOf(vec3iT, vectorOf(vec3fT, e)))],
  ['negation', (e) => ({ op: 'unop', type: f32T, uop: '-', a: e }) as Expr],
  ['member', (e) => ({ op: 'member', type: f32T, base: vectorOf(vec3fT, e), field: 'x' }) as Expr],
  ['call', (e) => callOf('sin', e)],
  ['inout argument', (e) => callOf('bump', elementAt(e))],
];

function literalsRendered(e: Expr, backend: Backend, parens: ParenMode): number {
  let count = 0;
  const counting: Backend = {
    ...backend,
    literal: (value, type) => {
      count++;
      return backend.literal(value, type);
    },
  };
  withDeclaredFns(DECLARES_BUMP, () => emitExpr(e, counting, parens));
  return count;
}

const CHAINS: readonly (readonly [string, ShaderType, Side])[] = [
  ['+', f32T, 'left'],
  ['+', f32T, 'right'],
  ['*', f32T, 'left'],
  ['+', i32T, 'left'],
  ['/', u32T, 'left'],
  ['/', i32T, 'right'],
  ['%', i32T, 'left'],
  ['<<', u32T, 'left'],
  ['&', u32T, 'right'],
];

describe('the emit walk renders each node of an expression at most once for each position (#1266)', () => {
  for (const backend of [wgslBackend, glslEs300Backend]) {
    for (const parens of ['full', 'minimal'] as const) {
      it(`${backend.id}, ${parens} parentheses`, () => {
        for (const [bop, type, side] of CHAINS) {
          for (const depth of [1, 6, 12]) {
            const rendered = literalsRendered(chain(depth, bop, type, side), backend, parens);
            const positions = rendered / (depth + 1);
            expect({ bop, side, depth, linear: positions >= 1 && positions <= 2 }).toEqual({
              bop,
              side,
              depth,
              linear: true,
            });
          }
        }
        for (const [name, wrap] of WRAPS) {
          const rendered = literalsRendered(nested(12, wrap), backend, parens);
          expect({ name, rendered }).toEqual({ name, rendered: 1 });
        }
      });
    }
  }
});

const terms = (count: number): string =>
  Array.from({ length: count }, (_, i) => `x * ${i + 2}.5`).join(' + ');

describe('a "use typeshade" expression of many chained terms (#1266)', () => {
  it('compiles on both targets with every term in the emit, and the editor takes it', () => {
    const { result } = bothTake(
      `"use typeshade";\nexport function f(x: f32): f32 { return ${terms(20)}; }`,
    );
    expect(result.wgsl?.match(/x \* \d+\.5/g)).toHaveLength(20);
    expect(result.glsl?.fragment?.match(/x \* \d+\.5/g)).toHaveLength(20);
  });

  it('reports an unknown name among the terms once in each half', () => {
    bothRefuse(
      `"use typeshade";\nexport function f(x: f32): f32 { return ${terms(24)} + nope; }`,
      'TS8022',
      'Unknown identifier "nope".',
    );
  });
});
