// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { compileModuleJs, generateModuleJs } from '../../cpu-codegen.js';
import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../../ir/index.js';
import { boolT, f32T, u32T, vec3fT } from '../../ir/index.js';
import { compileModule } from '../../oracle.js';
import { bothTake } from '../../../testing/both-halves.js';

const named = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
const lit = (type: ShaderType, value: number): Expr => ({ op: 'lit', type, value });
const bin = (type: ShaderType, a: Expr, bop: '+' | '%', b: Expr): Expr => ({
  op: 'binop',
  type,
  bop,
  a,
  b,
});
const at = (type: ShaderType, base: Expr, idx: Expr): Expr => ({ op: 'index', type, base, idx });
const listOf = (elem: ShaderType): ShaderType => ({ kind: 'array', elem, size: 4 });

const g = named('g', u32T);
const count: Stmt = { s: 'assign', target: g, expr: bin(u32T, g, '+', lit(u32T, 1)) };
const wi: FuncDecl = {
  name: 'wi',
  params: [],
  ret: u32T,
  body: [count, { s: 'return', expr: g }],
};
const call: Expr = { op: 'call', type: u32T, fn: 'wi', args: [], declRef: wi };
const third = bin(u32T, call, '%', lit(u32T, 3));
const plusFive = (target: Expr, expr: Expr = lit(f32T, 5)): Stmt => ({
  s: 'assignOp',
  target,
  bop: '+',
  expr,
});

function moduleOf(type: ShaderType, body: readonly Stmt[], result: Expr = g): ModuleDecl {
  const f: FuncDecl = {
    name: 'f',
    params: [],
    ret: f32T,
    body: [
      { s: 'assign', target: g, expr: lit(u32T, 0) },
      { s: 'var', name: 'xs', type },
      ...body,
      { s: 'return', expr: { op: 'call', type: f32T, fn: 'f32', args: [result] } },
    ],
  };
  return {
    structs: [],
    consts: [],
    bindings: [],
    vars: [{ name: 'g', type: u32T, space: 'private', init: lit(u32T, 0) }],
    funcs: [wi, f],
  };
}

const list = listOf(f32T);
const vectors = listOf(vec3fT);
const mat3x3fT: ShaderType = { kind: 'mat', cols: 3, rows: 3, elem: 'f32' };
const xs = (type: ShaderType): Expr => named('xs', type);
const x = (base: Expr): Expr => ({ op: 'member', type: f32T, base, field: 'x' });

function onEachEngine(m: ModuleDecl): unknown[] {
  return (['f64', 'f32'] as const).flatMap((precision) => {
    expect(generateModuleJs(m, { precision }).fallbacks).toEqual([]);
    return [compileModule, compileModuleJs].map((make) => make(m, { precision }).fns['f']!());
  });
}

const each = (value: number): number[] => [value, value, value, value];

describe('the index of a compound assignment on the CPU engines (issue #3058)', () => {
  const places: readonly (readonly [string, ShaderType, Expr, number])[] = [
    ['an element', list, at(f32T, xs(list), third), 1],
    ['a component', vec3fT, at(f32T, xs(vec3fT), third), 1],
    ['a component of an element', vectors, x(at(vec3fT, xs(vectors), third)), 1],
    ['two indices', vectors, at(f32T, at(vec3fT, xs(vectors), third), third), 2],
    ['an entry of a matrix', mat3x3fT, at(f32T, at(vec3fT, xs(mat3x3fT), third), third), 2],
    ['a component of a column', mat3x3fT, x(at(vec3fT, xs(mat3x3fT), third)), 1],
  ];

  it.each(places)('runs once for %s', (_name, type, target, want) => {
    expect(onEachEngine(moduleOf(type, [plusFive(target)]))).toEqual(each(want));
  });

  it('runs before the value, and the value runs once', () => {
    const value: Expr = { op: 'call', type: f32T, fn: 'f32', args: [call] };
    const store = plusFive(at(f32T, xs(list), third), value);
    const asF32 = (e: Expr): ModuleDecl => moduleOf(list, [store], e);
    expect(onEachEngine(asF32(g))).toEqual(each(2));
    expect(onEachEngine(asF32(at(f32T, xs(list), lit(u32T, 1))))).toEqual(each(2));
  });

  it('is read before an inner index that changes its variable', () => {
    const lists = listOf(list);
    const outer = bin(u32T, g, '%', lit(u32T, 4));
    const store = plusFive(at(f32T, at(list, xs(lists), outer), third));
    const kept = at(f32T, at(list, xs(lists), lit(u32T, 0)), lit(u32T, 1));
    expect(onEachEngine(moduleOf(lists, [store], kept))).toEqual(each(5));
  });

  it('prints once in a program that an author writes', () => {
    const { module } = bothTake(`"use typeshade";
function say(k: u32): u32 { console.log(k); return k; }
export function f(x: f32): f32 { const a: array<f32, 3> = [1., 2., 3.]; a[say(1)] += x; return a[1]; }`).result;
    for (const make of [compileModule, compileModuleJs]) {
      const printed: unknown[] = [];
      const consoleSink = (e: { readonly args: readonly unknown[] }): void => {
        printed.push(...e.args);
      };
      const m = make(module, { precision: 'f32', consoleSink });
      expect([m.fns['f']!(5), printed]).toEqual([7, [1]]);
    }
  });

  it('is read before a value that changes the variable of the index', () => {
    const store = plusFive(at(f32T, xs(list), g), {
      op: 'call',
      type: f32T,
      fn: 'f32',
      args: [call],
    });
    expect(onEachEngine(moduleOf(list, [store], at(f32T, xs(list), lit(u32T, 0))))).toEqual(
      each(1),
    );
  });

  it('runs once for each step in the header of a loop, after a continue too', () => {
    const k = named('k', u32T);
    const body: Stmt[] = [
      { s: 'assign', target: k, expr: bin(u32T, k, '+', lit(u32T, 1)) },
      {
        s: 'if',
        arms: [
          {
            cond: { op: 'compare', type: boolT, cop: '==', a: k, b: lit(u32T, 1) },
            body: [{ s: 'continue' }],
          },
        ],
      },
    ];
    const loop: Stmt = {
      s: 'for',
      init: plusFive(at(f32T, xs(list), third)),
      cond: { op: 'compare', type: boolT, cop: '<', a: k, b: lit(u32T, 3) },
      update: plusFive(at(f32T, xs(list), third)),
      body,
    };
    const m = moduleOf(list, [{ s: 'var', name: 'k', type: u32T, init: lit(u32T, 0) }, loop]);
    expect(onEachEngine(m)).toEqual(each(4));
  });
});
