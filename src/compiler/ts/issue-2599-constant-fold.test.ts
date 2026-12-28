// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import { kernelWorkgroups } from '../../core/kernel-workgroup.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import type { ModuleDecl } from '../../core/ir/index.js';
import { constantProgram } from './issue-2599-constant-fold/generate.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (body: string, result = 'f32', before = ''): string =>
  `"use typeshade";\n${before}export function t(f: f32): ${result} {\n  ${body}\n}\n`;

const run = (module: ModuleDecl, f = 0): unknown[] =>
  LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (x: number) => unknown)(f);
  });

const valuesAt = (source: string, f?: number): unknown[] => run(bothTake(source).result.module, f);

const at = (value: number): number[] => LEVELS.map(() => value);

const F = Math.fround;
const ONCE = F(1 / 2.2);
const STEPPED = F(F(1) / F(2.2));

describe('an f32 value folds rounded at each step (#2599)', () => {
  it('uses an example whose two values differ', () => {
    expect(ONCE).not.toBe(STEPPED);
  });

  it.each([
    ['const o = f32(16777217);\n  return o - 16777216.;', F(16777217) - 16777216],
    ['const o: f32 = 16777217.;\n  return o - 16777216.;', F(16777217) - 16777216],
    ['return f32(16777217) - f32(16777216);', F(16777217) - F(16777216)],
    ['return f32(16777217) - 16777216. > 0. ? 1. : 0.;', F(16777217) - 16777216 > 0 ? 1 : 0],
    ['const a: f32 = 1.;\n  const b: f32 = 2.2;\n  return a / b;', STEPPED],
    ['return f32(1.) / f32(2.2);', STEPPED],
  ])('%s', (body, value) => {
    expect(valuesAt(program(body))).toEqual(at(value));
  });

  it('gives the value that the same operation gives at run time', () => {
    const body = (read: string): string =>
      `const a: f32 = 1.;\n  const b: f32 = 2.2;\n  return (a ${read}) / (b ${read});`;
    expect(valuesAt(program(body('')))).toEqual(at(STEPPED));
    expect(valuesAt(program(body('+ f')))).toEqual(at(STEPPED));
  });

  it('converts the f32 value to an integer', () => {
    const body = 'const o = f32(16777217);\n  return i32(o - 16777216.);';
    expect(valuesAt(program(body, 'i32'))).toEqual(at(0));
  });

  it('converts written numbers under a unary minus exactly, as without it', () => {
    expect(valuesAt(program('return i32(16777217. * 1.);', 'i32'))).toEqual(at(16777217));
    expect(valuesAt(program('return i32(-(16777217. * 1.));', 'i32'))).toEqual(at(-16777217));
  });
});

describe('written numbers have the ECMAScript value, rounded once (#2599)', () => {
  it.each([
    ['const K = 1. / 2.2;\n  return K;', ''],
    ['return K;', 'const K = 1. / 2.2;\n'],
    ['return A / B;', 'const A = 1.;\nconst B = 2.2;\n'],
    ['const a = 1.;\n  const b = 2.2;\n  return a / b;', ''],
    ['return 1. / 2.2;', ''],
    ['return vec3(1. / 2.2).y;', ''],
    ['return min(1. / 2.2, 9.);', ''],
    ['const K: f32 = 1. / 2.2;\n  return K;', ''],
    ['return V.x;', 'const V = vec2(1. / 2.2, 0.);\n'],
  ])('%s (module: %s)', (body, before) => {
    expect(valuesAt(program(body, 'f32', before))).toEqual(at(ONCE));
  });

  it('writes the value where a target would round at each step', () => {
    const { wgsl, glsl } = bothTake(
      '"use typeshade";\n@fragment export function fs(): vec4 {\n  return vec4(1. / 2.2);\n}\n',
    ).result;
    expect(wgsl).toContain('vec4<f32>(0.45454545454545453)');
    expect(glsl!.fragment).toContain('vec4(0.45454545454545453)');
  });

  it('keeps the names where every target gives the same value', () => {
    const { result } = bothTake(program('return f * (R * R);', 'f32', 'const R = 18.;\n'));
    expect(result.wgsl).toContain('(R * R)');
  });

  it.each([
    ['return -(16777217. * 1.) + 16777216.;', F(-(16777217 * 1) + 16777216)],
    ['return 2.2 * (-(-3.));', F(2.2 * 3)],
    ['return -(5. + 0.001) / 3. * 1.;', F((-(5 + 0.001) / 3) * 1)],
  ])('reads a unary minus as part of the tree: %s', (body, value) => {
    expect(valuesAt(program(body))).toEqual(at(value));
  });

  it('keeps the function that later readers know', () => {
    const source =
      '"use typeshade";\n@workgroup_size([128])\nexport function scale(out: array<f32>, ' +
      'a: array<f32>): void {\n  for (let i = 0; i < a.length; i++) { out[i] = a[i] * (1. / 2.2); ' +
      '}\n}\n';
    const { module } = bothTake(source).result;
    expect(module.funcs.map((f) => kernelWorkgroups.get(f))).toEqual([128]);
  });

  it('leaves an operation that has no compile-time value to run time', () => {
    expect(valuesAt(program('return 1. / 1e-310;'))).toEqual(at(Infinity));
    expect(valuesAt(program('return 1. / 0.;'))).toEqual(at(Infinity));
    expect(valuesAt(program('return 1. / 0. + 1. / 2.2;'))).toEqual(at(Infinity));
    expect(valuesAt(program('return f32(3e38) * 10. / 10.;'))).toEqual(at(Infinity));
    const overflow = 'const K: f32 = 3e38;\n  return K * 10. / 10.;';
    expect(valuesAt(program(overflow))).toEqual(at(Infinity));
  });

  it('keeps a step past the range of f32 inside written numbers', () => {
    expect(valuesAt(program('return 3e38 * 10. / 10.;'))).toEqual(at(F(3e38)));
    const named = 'const K = 3e38 * 10.;\n  return K / 10.;';
    expect(valuesAt(program(named))).toEqual(at(F(3e38)));
  });

  it('keeps the sign of a negative zero', () => {
    const { result } = bothTake(program('const Z = 1e-50;\n  return 1. / -(Z * Z);'));
    expect(run(result.module)).toEqual(at(-Infinity));
    expect(result.wgsl).toContain('/ -0.0)');
    expect(valuesAt(program('const z: f32 = 0.;\n  return 1. / (-z + 0.);'))).toEqual(at(Infinity));
  });

  it.each([
    ['const N = -1e-50;\n  return N * 1e30 * 1e20;', -1],
    ['const N = 0. * -1.;\n  const J = 16777217.;\n  return (N + J) - 16777216.;', 1],
  ])('reads a constant whose f32 value is a negative zero: %s', (body, value) => {
    expect(valuesAt(program(body))).toEqual(at(value));
  });
});

describe('generated constant expressions (#2599)', () => {
  it('gives one value at every level, the value of its two kinds of constant', () => {
    const differences: string[] = [];
    let compared = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const p = constantProgram(seed);
      if (p === undefined) continue;
      const { module, diagnostics } = compile(program(p.body, p.result));
      expect(diagnostics.map((d) => d.message)).toEqual([]);
      compared++;
      const got = run(module);
      if (got.some((x) => x !== p.value)) {
        differences.push(`seed ${String(seed)}: ${p.body} gave ${got.join('/')}, not ${p.value}`);
      }
    }
    expect(differences).toEqual([]);
    expect(compared).toBeGreaterThan(380);
  });
});
