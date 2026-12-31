// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { bothTake } from '../../testing/both-halves.js';
import type { Expr, ModuleDecl, ShaderType } from '../ir/index.js';
import { f32T } from '../ir/index.js';
import { emitGlslModule } from '../backends/glsl.js';
import { emitFuncs, emitModuleAt, wgslBackend } from '../backends/wgsl.js';
import { lowerForBackend } from '../emit.js';

const helpers = (call: string): string => `"use typeshade"
function root(a: f32): f32 { return sqrt(a); }
function scale(a: f32, b: f32): f32 { return a * b; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(${call} + uv.y, 0., 0., 1.); }
`;

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const handWritten = (expr: Expr): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs: [{ name: 'k', params: [], ret: f32T, body: [{ s: 'return', expr }] }],
});
const sqrtOfMinusOne = handWritten({ op: 'call', type: f32T, fn: 'sqrt', args: [lit(-1)] });
const threeE38Times10 = handWritten({
  op: 'binop',
  type: f32T,
  bop: '*',
  a: lit(3e38),
  b: lit(10),
});

const acosOfSqrtOfFour = handWritten({
  op: 'call',
  type: f32T,
  fn: 'acos',
  args: [{ op: 'call', type: f32T, fn: 'sqrt', args: [lit(4)] }],
});

const paths: readonly [string, (m: ModuleDecl) => string][] = [
  ['emitModuleAt O0', (m) => emitModuleAt(m, 'O0')],
  ['emitModuleAt O1', (m) => emitModuleAt(m, 'O1')],
  ['emitModuleAt O2', (m) => emitModuleAt(m, 'O2')],
  [
    'lowerTimed',
    (m) =>
      lowerForBackend(m, wgslBackend, 'O2', undefined, () => {})
        .funcs.map((f) => wgslBackend.emitFunc(f))
        .join('\n'),
  ],
  ['emitFuncs', (m) => emitFuncs(m.funcs)],
];

describe('a constant operation the target refuses is bound on every emit path', () => {
  for (const [name, emit] of paths) {
    it(`${name}: sqrt(-1.0) and 3e+38 * 10.0 become a let and a read of it`, () => {
      const root = emit(sqrtOfMinusOne);
      expect(root).toMatch(/let _c\d+ = -1\.0;/);
      expect(root).toMatch(/sqrt\(_c\d+\)/);
      expect(root).not.toContain('sqrt(-1.0)');
      const scale = emit(threeE38Times10);
      expect(scale).toMatch(/let _c\d+ = 3e\+38;/);
      expect(scale).toMatch(/\(_c\d+ \* 10\.0\)/);
    });
  }

  for (const [name, emit] of paths) {
    it(`${name}: acos(sqrt(4.0)) becomes a let of sqrt(4.0) and a read of it`, () => {
      const text = emit(acosOfSqrtOfFour);
      expect(text).toMatch(/let _c\d+ = sqrt\(4\.0\);/);
      expect(text).toMatch(/acos\(_c\d+\)/);
      expect(text).not.toContain('acos(sqrt(4.0))');
    });
  }

  it('root(-1.) through a helper holds the let and no sqrt(-1.0) at O2', () => {
    const wgsl = emitModuleAt(compile(helpers('root(-1.)')).module, 'O2');
    expect(wgsl).toMatch(/let _c\d+ = -1\.0;/);
    expect(wgsl).toMatch(/sqrt\(_c\d+\)/);
    expect(wgsl).not.toMatch(/sqrt\(-1(\.0)?\)/);
  });

  it('scale(3e38, 10.) through a helper holds the let and no 3e+39 at O2', () => {
    const wgsl = emitModuleAt(compile(helpers('scale(3e38, 10.)')).module, 'O2');
    expect(wgsl).toMatch(/let _c\d+ = 3e\+38;/);
    expect(wgsl).toMatch(/\(_c\d+ \* 10\.0\)/);
    expect(wgsl).not.toContain('3e+39');
  });

  it('the text compile() returns holds the same let', () => {
    expect(compile(helpers('root(-1.)')).wgsl).toMatch(/sqrt\(_c\d+\)/);
    expect(compile(helpers('scale(3e38, 10.)')).wgsl).toMatch(/\(_c\d+ \* 10\.0\)/);
  });

  it.each([
    ['n.wx[k]', 2],
    ['n.wzyx[k]', 4],
  ])('a write at %s, one past the swizzle, hides the lane from each target', (place, k) => {
    const { module } = bothTake(`"use typeshade";
export function f(p: i32): f32 {
  let n = vec4(1., 2., 3., 4.);
  for (let k = ${k}; k < ${k + 1}; k++) { if (p > 5) { ${place} = 7.; } }
  return n.x + n.w;
}`).result;
    for (const text of [emitModuleAt(module, 'O2'), emitGlslModule(module)])
      expect(text).toMatch(/_c(\d+) = [^;]*\[[24]\];[^]*n\[_c\1\] = 7\.0;/);
  });

  it.each([
    ['x + sqrt(array<f32, 2>(-1., 1.)[0])', 'sqrt(-1'],
    ['x + array<f32, 2>(1e38, 1.)[0] * 10.', '1e+39'],
  ])('%s, an element of a list of constants, reaches the target as a name', (expr, folded) => {
    const { module } = bothTake(`"use typeshade";
export function f(x: f32): f32 { return ${expr}; }`).result;
    const text = emitModuleAt(module, 'O2');
    expect(text).toMatch(/let _c\d+ = /);
    expect(text).not.toContain(folded);
  });

  it('divides by a zero of a list as by a written zero', () => {
    const { module } = bothTake(`"use typeshade";
export function f(x: i32): i32 { return x / array<i32, 2>(0, 1)[0]; }`).result;
    expect(emitModuleAt(module, 'O2')).toContain('return x;');
  });

  it('keeps a call in another element of the list', () => {
    const i32T: ShaderType = { kind: 'scalar', scalar: 'i32' };
    const int = (value: number): Expr => ({ op: 'lit', type: i32T, value });
    const bump: Expr = { op: 'call', type: i32T, fn: 'bump', args: [] };
    const list: ShaderType = { kind: 'array', elem: i32T, size: 2 };
    const picked: Expr = {
      op: 'index',
      type: i32T,
      base: { op: 'construct', type: list, args: [int(0), bump] },
      idx: int(0),
    };
    const quotient = handWritten({ op: 'binop', type: i32T, bop: '/', a: int(8), b: picked });
    for (const [, emit] of paths) expect(emit(quotient)).toContain('bump()');
  });
});

describe('mod of a constant and a divisor of 0', () => {
  const reading = (value: string, before = ''): string =>
    `"use typeshade"\n${before}@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(${value}); }\n`;

  for (const [title, source] of [
    ['a scalar', reading('mod(2., 0.)')],
    ['zero by zero', reading('mod(0., 0.)')],
    ['one lane of a vector', reading('mod(vec2(2., 3.), vec2(1., 0.)).x')],
    ['a vector and a scalar', reading('mod(vec3(2.), 0.).x')],
    ['a divisor that folds to 0', reading('1. + mod(2., 1. - 1.)')],
    ['a module constant', reading('K', 'const K = mod(2., 0.);\n')],
  ] as const) {
    it(`${title}: the divisor is a let on O0, O1 and O2`, () => {
      const { result } = bothTake(source);
      for (const level of ['O0', 'O1', 'O2'] as const) {
        const wgsl = emitModuleAt(result.module!, level);
        expect(wgsl, level).toMatch(/let _c\d+ = .*(0\.0\)?|1\.0 - 1\.0\));/);
        expect(wgsl, level).toMatch(/\* floor\(.* \/ _c\d+\)/);
      }
    });
  }

  it('keeps a divisor that is not 0 and one that the shader computes', () => {
    expect(bothTake(reading('mod(5., 3.)')).result.wgsl).not.toMatch(/let _c\d/);
    expect(bothTake(reading('mod(2., uv.x)')).result.wgsl).not.toMatch(/let _c\d/);
    expect(bothTake(reading('mod(uv.x, 0.)')).result.wgsl).not.toMatch(/let _c\d/);
  });
});
