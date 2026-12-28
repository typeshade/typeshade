// Verifies: Rule 9.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { emitGlslModule } from '../backends/glsl.js';
import { emitModule } from '../backends/wgsl.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { makeCtx, callFunction } from '../debug/interp.js';
import { drain } from '../debug/interp/drain.js';
import { dispatchPhased } from '../debug/phased.js';
import { compileModule } from '../oracle.js';
import { mangleModule } from '../passes/mangle.js';
import { optimizeAt } from '../passes/opt/index.js';
import { proveKernels } from '../passes/parallel-loop.js';
import { renameFunctions } from '../passes/rename-predeclared.js';
import { uniformityViolations } from '../passes/uniformity.js';
import type { Expr } from './nodes.js';
import type { ModuleDecl } from './index.js';
import { castOf, integerCastOf, saturatingCastOf } from './cast-of.js';
import { f32T, u32T } from './types.js';

const NAMES = ['f32', 'i32', 'u32', 'f64'] as const;

function moduleOf(source: string): ModuleDecl {
  const { diagnostics, module } = compile(`"use typeshade";\n${source}\n`);
  expect(diagnostics.filter((d) => d.category === 'error').map((d) => d.message)).toEqual([]);
  return module;
}

const declaredAs = (name: string, m: ModuleDecl): ModuleDecl =>
  renameFunctions(m, new Map([['q', name]]));

function valuesOf(m: ModuleDecl, args: readonly number[]): unknown[] {
  const levels = (['O0', 'O1', 'O2'] as const).map((level) => optimizeAt(m, level));
  return levels.flatMap((at) => [
    compileModule(at).fns['g']!(...args),
    compileModuleJs(at).fns['g']!(...args),
    drain(
      callFunction(
        at.funcs.find((f) => f.name === 'g')!,
        [...args],
        undefined,
        makeCtx(at, false),
      ),
    ),
  ]);
}

const PROGRAMS: readonly (readonly [string, string, readonly number[], number])[] = [
  [
    'a float argument, which a conversion truncates',
    'function q(x: f32): f32 { return x + 1.5; }\nexport function g(x: f32): f32 { return q(x); }',
    [2.25],
    3.75,
  ],
  [
    'a constant argument, which a conversion folds',
    'function q(x: i32): i32 { return x + 40; }\nexport function g(x: i32): i32 { return x + q(2); }',
    [0],
    42,
  ],
  [
    'the conversions the compiler writes beside it',
    'function q(x: f32): f32 { return x + 1.; }\n' +
      'export function g(x: f32): f32 { const i = i32(x); const u = u32(x); return q(f32(i)) * 100. + f32(i) * 10. + f32(u); }',
    [4],
    544,
  ],
  [
    'the same argument given to it and to a conversion',
    'function q(x: i32): i32 { return x * 7; }\n' +
      'export function g(x: f32): i32 { const a = i32(x) + 1; const b = i32(u32(a)); return q(a) * 10 + q(a) + b; }',
    [2],
    234,
  ],
];

describe('a call through a declaration is no conversion, whatever its name (Rule 9.5)', () => {
  describe.each(NAMES)('a function named %s', (name) => {
    it.each(PROGRAMS)('with %s', (_what, source, args, want) => {
      const m = declaredAs(name, moduleOf(source));
      expect(m.funcs.some((f) => f.name === name)).toBe(true);
      expect(valuesOf(m, args)).toEqual(Array(9).fill(want));
    });

    it('is emitted as the same function of another name is', () => {
      for (const [, source] of PROGRAMS) {
        const m = moduleOf(source);
        for (const emit of [emitModule, (x: ModuleDecl) => emitGlslModule(x, 'fragment')]) {
          expect(emit(declaredAs(name, m))).toBe(emit(m).replaceAll(/\bq\b/g, `${name}_`));
        }
      }
    });

    it('keeps the conversions of its module when the module is mangled', () => {
      const [, source, args, want] = PROGRAMS[2]!;
      const { module, renames } = mangleModule(declaredAs(name, moduleOf(source)));
      expect(renames.get(name)).toBeDefined();
      expect(compileModule(module).fns[renames.get('g')!]!(...(args as number[]))).toBe(want);
    });

    it('is split at its barrier, and a conversion beside it is not', () => {
      const m = moduleOf(
        'declare const out: storage<array<f32>, "read_write">;\n' +
          'let shared: workgroup<array<f32, 4>>;\n' +
          'function q(x: f32): f32 { shared[0] = x; workgroupBarrier(); return shared[0]; }\n' +
          '@compute([4]) export function main(id: builtin<"local_invocation_index">) {\n' +
          '  const i = i32(id); const u = u32(i); const d = f32(i);\n' +
          '  const v = q(1.); out[id] = v + f32(u) + d;\n}',
      );
      const out = [0, 0, 0, 0];
      dispatchPhased(declaredAs(name, m), 'main', [1, 1, 1], { out });
      expect(out).toEqual([1, 3, 5, 7]);
    });

    it('is not proved to give each iteration an element of its own', () => {
      const loop = (index: string): ModuleDecl =>
        moduleOf(
          'function q(x: u32): u32 { return x / 2; }\n' +
            `export function f(xs: array<f32>) { for (let i = 0; i < xs.length; i++) { xs[${index}] = 1.; } }`,
        );
      const proved = (m: ModuleDecl) => proveKernels(m)[0]!.loops.map((l) => l.ok);
      expect(proved(loop('i'))).toEqual([true]);
      expect(proved(loop('q(i)'))).toEqual([false]);
      expect(proved(declaredAs(name, loop('q(i)')))).toEqual([false]);
    });
  });

  it('a derivative in it is none of the conversion of its name', () => {
    const m = moduleOf(
      'function q(x: f32): f32 { return dpdx(x); }\n' +
        '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {\n' +
        '  const d = q(uv.x); let s = 0.; const i = i32(uv.y);\n' +
        '  if (uv.x > 0.5) { s = f32(i); }\n  return vec4(d, s, 0., 1.);\n}',
    );
    expect(uniformityViolations(declaredAs('f32', m))).toEqual([]);
  });

  it('castOf reads the name only of a call with no declaration', () => {
    const arg: Expr = { op: 'lit', type: f32T, value: 1 };
    const cast = { op: 'call', type: u32T, fn: 'u32', args: [arg] } as const;
    const declared = {
      ...cast,
      declRef: { name: 'u32', params: [], ret: u32T, body: [] },
    } as const;
    expect([castOf(cast), integerCastOf(cast), saturatingCastOf(cast)]).toEqual(
      Array(3).fill('u32'),
    );
    expect([castOf(declared), integerCastOf(declared), saturatingCastOf(declared)]).toEqual(
      Array(3).fill(undefined),
    );
    expect(castOf({ ...cast, fn: 'f32' })).toBe('f32');
    expect(integerCastOf({ ...cast, fn: 'f32' })).toBeUndefined();
    expect(castOf({ ...cast, fn: 'fract' })).toBeUndefined();
    expect(castOf(arg)).toBeUndefined();
  });
});
