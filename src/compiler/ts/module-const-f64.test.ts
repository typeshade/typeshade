// Verifies: Rule 6.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileModule } from '../../core/oracle.js';
import { LIBM } from '../../core/cpu-runtime.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { fp64Lower } from '../../core/passes/fp64-lower.js';
import { splitF64 } from '../../core/fp64/df64-lib.js';
import { F64_BUILTINS } from '../../core/fp64/twins.js';
import { emitModule } from '../../core/backends/wgsl.js';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { hostFace } from './host-face.js';
import { compileTsSource } from './source-file.js';
import { bothTake } from '../../testing/both-halves.js';

const OVERFLOW =
  'Module const "K" is f64, but its value cannot be represented by two finite f32 words. ' +
  "Use a finite value within the emulated double's f32 range.";

function both(source: string) {
  const result = compile(source);
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', source);
  return { result, service, editor: service.getDiagnostics('a.shade.ts') };
}

function valueOf(expr: string, want: number, before = '', inferred = false) {
  const source = `"use typeshade";
${before}
const K${inferred ? '' : ': f64'} = ${expr};
export function k(): f64 { return K; }
`;
  const { result, service, editor } = both(source);
  expect(result.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  expect(editor).toEqual([]);
  expect(
    service.getHover('a.shade.ts', service.positionAt('a.shade.ts', source.indexOf('const K') + 6))
      ?.contents,
  ).toContain('f64');
  const constant = result.module.consts.find((c) => c.name === 'K')!;
  expect(constant.type).toEqual({ kind: 'f64' });
  expect(constant.valueExpr).toBeUndefined();
  expect(constant.cpuValue).toBe(want);
  expect(compileModule(result.module).fns.k!()).toBe(want);
  expect(compileModuleJs(result.module).fns.k!()).toBe(want);
  for (const flavor of ['float', 'integer'] as const) {
    const lowered = fp64Lower(result.module, { flavor });
    const pair = compileModule(lowered, { precision: 'f32' }).fns.k!();
    expect(pair).toEqual(splitF64(want));
    const wgsl = emitModule(result.module, { fp64Flavor: flavor });
    const glsl = emitGlslModule(result.module, undefined, { fp64Flavor: flavor });
    expect(wgsl).toMatch(/const K: vec2<f32> = vec2<f32>\(/);
    expect(glsl).toMatch(/const vec2 K = vec2\(/);
    expect(wgsl).not.toMatch(/const K[^\n]*df64_/);
    expect(glsl).not.toMatch(/const vec2 K[^\n]*df64_/);
  }
  return result;
}

describe('f64 module constants', () => {
  it.each([
    ['0.1', 0.1],
    ['-0.1', -0.1],
    ['2 * Math.PI', 2 * Math.PI],
    ['f64(1 / 3)', 1 / 3],
    ['-0.', -0],
    ['sin(0.1)', LIBM.sinF64(0.1)],
    ['f64(sin(0.1))', LIBM.sinF64(0.1)],
    ['f64(true)', 1],
    ['1e-50', 1e-50],
    ['3.4028234663852886e38', 3.4028234663852886e38],
  ] as const)('keeps the double of %s and emits its literal pair', (expr, want) => {
    valueOf(expr, want);
  });

  it.each([
    ['f64(f32(0.1))', Math.fround(0.1)],
    ['f64((-f32(0.1)))', -Math.fround(0.1)],
    ['f64(f32(0.1) + f32(0.2))', Math.fround(Math.fround(0.1) + Math.fround(0.2))],
    ['f64(f32(f64(1 / 3)))', Math.fround(1 / 3)],
    ['f64(sin(f32(0.1)))', Math.fround(LIBM.sinF64(Math.fround(0.1)))],
    ['f64(f32(0.1) * 2)', Math.fround(0.1) * 2],
    ['f64(ceil(0.1))', 1],
    ['f64(f32(firstLeadingBit(i32(-1))))', -1],
    ['f64(f32(firstLeadingBit(u32(4294967295))))', 31],
    ['f64(f32(u32(0) - u32(1)))', Math.fround(4294967295)],
    ['f64(f32((f32(16777216) + 1) - 1))', 16777215],
    ['f64(f32(((f32(16777216) + 1) - 1) + 0))', 16777215],
    ['f64(f32(i32(((f32(16777216) + 1) - 1) + 0)))', 16777215],
    ['f64(f32((16777216 + 1) - 1))', 16777216],
    ['f64(f32(((16777216 + 1) - 1) + 0))', 16777216],
    ['f64(f32(i32(((16777216 + 1) - 1) + 0)))', 16777216],
  ] as const)('preserves typed subexpressions of %s', (expr, want) => {
    valueOf(expr, want);
  });

  it('widens an earlier f32 recorded value and rounds each subsequent f32 operation', () => {
    valueOf('f64(A)', Math.fround(0.1), 'const A: f32 = 0.1;');
    valueOf('f64((A + 1) - A)', 0, 'const A: f32 = 16777216;');
    valueOf('f64(A)', Math.fround(LIBM.sinF64(0.1)), 'const A: f32 = sin(0.1);');
    valueOf('f64(B)', 1, 'const A: f32 = 16777216; const B: f32 = abs((A + 1) - A);');
    valueOf('A / 2', Math.PI, 'const A: f64 = 2 * Math.PI;');
    valueOf('f64(1 / ((A + 0.5) - A - 0.5))', -2, 'const A: f32 = 16777216;', true);
  });

  it.each([
    ['f64(0.1)', 0.1],
    ['f64(-f32(0.1))', -Math.fround(0.1)],
    ['A', 0.1],
    ['A * 2', 0.2],
    ['sqrt(A)', Math.sqrt(0.1)],
  ] as const)('infers f64 for %s without losing precision boundaries', (expr, want) => {
    valueOf(expr, want, 'const A: f64 = 0.1;', true);
  });

  it('folds f64 builtins through the oracle definitions', () => {
    const cases = [
      ['abs(f64(-0.1))', 0.1],
      ['ceil(f64(1.25))', 2],
      ['exp(f64(0.1))', Math.exp(0.1)],
      ['cos(f64(0.1))', LIBM.cosF64(0.1)],
      ['floor(f64(-0.1))', -1],
      ['fract(f64(1.25))', 0.25],
      ['max(f64(0.1), f64(0.2))', 0.2],
      ['min(f64(0.1), f64(0.2))', 0.1],
      ['mix(f64(2), f64(5), f32(0.1))', 2 + 3 * Math.fround(0.1)],
      ['round(f64(2.5))', 2],
      ['sin(f64(0.1))', LIBM.sinF64(0.1)],
      ['sqrt(f64(2))', Math.sqrt(2)],
    ] as const;
    for (const [expr, want] of cases) valueOf(expr, want);
  });

  const ARGUMENTS: Readonly<Record<string, readonly number[]>> = {
    acosh: [1.3],
    atan2: [0.3, -0.7],
    clamp: [0.3, -1, 0.2],
    fma: [0.1, 0.2, 0.3],
    ldexp: [0.1, 3],
    max: [0.1, 0.2],
    min: [0.1, 0.2],
    mix: [2, 5, 0.1],
    mod: [-7.3, 2],
    pow: [0.3, 0.7],
    smoothstep: [0, 1, 0.3],
    step: [0.3, 0.7],
  };
  const SPELLED: Readonly<Record<string, string>> = {
    atan2: 'atan',
    cbrt: 'Math.cbrt',
    expm1: 'Math.expm1',
    log10: 'Math.log10',
    log1p: 'Math.log1p',
  };

  it.each([...F64_BUILTINS])(
    'gives %s over constants the value of the call in a function',
    (name) => {
      const values = ARGUMENTS[name] ?? [0.3];
      const names = values.map((_, i) => 'abc'[i]!);
      const typed = names.map((n, i) => `${n}: ${name === 'ldexp' && i === 1 ? 'i32' : 'f64'}`);
      const call = (args: readonly (string | number)[]): string =>
        name === 'pow' ? args.join(' ** ') : `${SPELLED[name] ?? name}(${args.join(', ')})`;
      const { result } = bothTake(`"use typeshade";
const K: f64 = ${call(values)};
export function constant(): f64 { return K; }
export function called(${typed.join(', ')}): f64 { return ${call(names)}; }
`);
      const want = result.eval('called', [...values]);
      expect(result.module.consts.find((c) => c.name === 'K')!.cpuValue).toBe(want as number);
      expect(result.eval('constant', [])).toBe(want);
    },
  );

  it('folds a remainder with the sign of the dividend, as TypeScript does', () => {
    valueOf('f64(-7.5) % 2', -1.5);
  });

  it('keeps qualified namespace and unwritten static constants in source order', () => {
    valueOf(
      'N.B + C.B',
      0.5,
      `namespace N {
  export const A: f64 = 0.1;
  export const B = N.A * 2;
}
class C {
  static A: f64 = 0.1;
  static B = this.A * 3;
}`,
    );
  });

  it('preserves existing scalar declarations after an f64 initializer', () => {
    const result = valueOf(
      'f64(f32(0.1))',
      Math.fround(0.1),
      `const F: f32 = f32(0.1);
const I: i32 = 3;
const U: u32 = 4;
const B: bool = true;`,
    );
    expect(result.module.consts.slice(0, 4).map((c) => [c.cpuValue, c.valueExpr])).toEqual([
      [0.1, undefined],
      [3, undefined],
      [4, undefined],
      [1, undefined],
    ]);
    const after = both(`"use typeshade";
const K = f64(-f32(0.1));
const F: f32 = f32(0.1);
export function k(): f32 { return F; }
`);
    expect(after.editor).toEqual([]);
    expect(after.result.module.consts[1]).toMatchObject({ cpuValue: 0.1 });
    expect(after.result.module.consts[1]!.valueExpr).toBeUndefined();
  });

  it.each(['f64(1e38) * 4', 'sqrt(f64(-1))', 'f64(3.4028234663852886e38) * 1.000001'])(
    'refuses %s once at its declaration',
    (expr) => {
      const source = `"use typeshade";
const K: f64 = ${expr};
const L = K / 2;
export function k(): f64 { const x = L; return x; }
`;
      const { result, editor } = both(source);
      expect(result.diagnostics.map((d) => [d.code, d.message])).toEqual([['TS8003', OVERFLOW]]);
      expect(editor.map((d) => [d.code, d.message])).toEqual([['TS8003', OVERFLOW]]);
      expect(result.diagnostics[0]!.start).toBe(source.indexOf('K: f64'));
      expect(result.wgsl).toBeUndefined();
    },
  );

  it('restores precision and static context after a refused initializer', () => {
    const { result, editor } = both(`"use typeshade";
class C {
  static K: f64 = f64(1e38) * 4;
  static F: f32 = f32(0.1);
}
const F: f32 = f32(0.1);
export function k(): f32 { return C.F + F; }
`);
    expect(result.diagnostics).toHaveLength(1);
    expect(editor).toHaveLength(1);
    expect(result.module.consts.map((c) => [c.name, c.cpuValue, c.valueExpr])).toEqual([
      ['C_F', 0.1, undefined],
      ['F', 0.1, undefined],
    ]);
  });

  it.each(['i32(1)', 'I'])('does not implicitly widen integer initializer %s', (expr) => {
    const { result, editor } = both(`"use typeshade";
const I: i32 = 1;
const K: f64 = ${expr};
export function k(): f64 { return K; }
`);
    const message =
      'Module const "K" is f64, but its initializer is i32. ' +
      'Cast it, e.g. f64(...), or change the annotation.';
    expect(result.diagnostics.map((d) => [d.code, d.message])).toEqual([['TS8003', message]]);
    expect(editor.map((d) => [d.code, d.message])).toEqual([['TS8003', message]]);
  });

  it('uses typed f32 values for float-to-integer conversion range checks', () => {
    valueOf('f64(f32(i32(f32(-2147483649))))', -2147483648, '', true);
    for (const [kind, written, rounded, bounds, clamp] of [
      ['i32', '2147483647', '2147483648', '-2147483648 to 2147483647', '-2147483648., 2147483647.'],
      ['u32', '4294967295', '4294967296', '0 to 4294967295', '0., 4294967295.'],
    ] as const) {
      const { result, editor } = both(`"use typeshade";
const K = f64(f32(${kind}(f32(${written}))));
export function k(): f64 { return K; }
`);
      const message =
        `${kind}(${rounded}) is out of range: ${kind === 'u32' ? 'a' : 'an'} ${kind} ` +
        `holds ${bounds}, and the two targets compute different values for a float that does not. ` +
        'Measured: u32(-1.) is 0 on WGSL and 4294967295 on GLSL ES 3.00, and u32(4.3e9) ' +
        'is 4294967295 there and 5032960 here. Clamp it first if you want one answer, ' +
        `e.g. ${kind}(clamp(x, ${clamp})).`;
      expect(result.diagnostics.map((d) => [d.code, d.message])).toEqual([['TS8003', message]]);
      expect(editor.map((d) => [d.code, d.message])).toEqual([['TS8003', message]]);
    }
  });

  it('keeps original diagnostics and editor types when a typed retry is not f64', () => {
    const initializer = 'f32(i32(f32(-2147483649)))';
    const sources = ['', ': f32'].map(
      (annotation) => `"use typeshade";
const K${annotation} = ${initializer};
const NEXT: f32 = 0.1;
export function k(): f32 { return NEXT; }
`,
    );
    const observed = sources.map((source) => {
      const { result, service, editor } = both(source);
      const start = source.indexOf(initializer);
      const records = compileTsSource(source)
        .expressions.filter((e) => e.start >= start && e.start < start + initializer.length)
        .map((e) => ({ start: e.start - start, length: e.length, type: e.type }));
      return {
        diagnostics: result.diagnostics.map((d) => [d.code, d.message]),
        editor: editor.map((d) => [d.code, d.message]),
        hover: service.getHover(
          'a.shade.ts',
          service.positionAt('a.shade.ts', source.indexOf('return NEXT') + 7),
        )?.contents,
        records,
      };
    });
    expect(observed[0]).toEqual(observed[1]);
    expect(observed[0]!.diagnostics).toHaveLength(1);
    expect(observed[0]!.diagnostics[0]![1]).toContain('i32(-2147483649) is out of range');
    expect(observed[0]!.hover).toContain('f32');
    expect(observed[0]!.records.some((e) => e.start === 0 && e.length === initializer.length)).toBe(
      false,
    );
  });

  it('retains refusals for nonconstant shapes and unsupported operations on both halves', () => {
    const constant =
      'Module const "K" must be constant: a scalar literal, a whole earlier module ' +
      'const, or supported scalar arithmetic and math builtins over those with a non-zero ' +
      'divisor. It cannot call a declared function, read a resource, or take a component, field or element that is not f64 or is inside a larger expression.';
    for (const [before, expr, code, message] of [
      ['const V = vec3(1., 2., 3.);', 'f64(V.x)', 'TS8003', constant],
      ['const V: array<f32, 2> = [1., 2.];', 'f64(V[0])', 'TS8003', constant],
      [
        'const A: f32 = 16777216;',
        'f64(1) / f64((A + 1) - A)',
        'TS8003',
        '"f64(1) / f64((A + 1) - A)" is evaluated when the shader runs, and a module constant has no such time. A module constant with this form is not supported yet. The form compiles inside a function.',
      ],
      [
        'function f(): f64 { return 1.; }',
        'f()',
        'TS8003',
        'Module const "K" must be constant, and "f()" calls a function this file declares. A module constant is folded before any function exists, so build the value inside the function that reads it.',
      ],
      ['declare const U: uniform<f32>;', 'f64(U)', 'TS8022', 'Unknown identifier "U".'],
      ['let A: f32 = 1.;', 'f64(A)', 'TS8022', 'Unknown identifier "A".'],
      [
        'const B: bool = true;',
        'B',
        'TS8003',
        'Module const "K" is f64, but its initializer is bool. Change the annotation to bool.',
      ],
    ]) {
      const { result, editor } = both(`"use typeshade";
${before}
const K: f64 = ${expr};
const L = K;
export function k(): f64 { return L; }
`);
      expect(
        result.diagnostics.map((d) => [d.code, d.message]),
        expr,
      ).toEqual([[code, message]]);
      expect(
        editor.map((d) => [d.code, d.message]),
        expr,
      ).toEqual([[code, message]]);
    }
  });

  it('links imported f64 constants and exports a scalar host value', () => {
    const source = `"use typeshade";
import { A as BASE } from './a';
export const K = BASE * 2;
export function k(): f64 { return K; }
`;
    const dependency = '"use typeshade"; export const A: f64 = 0.1;';
    const readDocument = (name: string) => (name === '/app/a.ts' ? dependency : undefined);
    const result = compile(source, { fileName: '/app/m.shade.ts', readDocument });
    expect(result.diagnostics).toEqual([]);
    expect(compileModule(result.module).fns.k!()).toBe(0.2);
    const service = createTypeshadeLanguageService({ readDocument });
    service.openDocument('/app/m.shade.ts', source);
    expect(service.getDiagnostics('/app/m.shade.ts')).toEqual([]);
    const face = hostFace(source, { fileName: '/app/m.shade.ts', readDocument });
    expect(face.diagnostics).toEqual([]);
    expect(face.view).toContain('export declare const K: f64;');
    expect(face.code).toContain('0.2');
  });
});

describe('a module constant of doubles is folded from written numbers', () => {
  it('for a list, a struct, a matrix and arithmetic over them', () => {
    const source = `"use typeshade";
const T = [f64(0.1), 0.2];
interface Point { x: f64; y: f64 }
const POINT: Point = { x: 0.1, y: 0.2 };
const M = mat2<f64>(0.1, 0, 0, 0.2);
const SQUARE = M * M;
const ROOT: f64 = Math.sqrt(2);
export function k(i: i32): f64 { return T[i] + POINT.y + SQUARE[0].x + ROOT; }
`;
    const { result } = bothTake(source);
    expect(result.wgsl).not.toMatch(/^const .*df64_/m);
    const value = compileModuleJs(result.module).fns.k!(1);
    expect(value).toBeCloseTo(0.2 + 0.2 + 0.1 * 0.1 + Math.SQRT2, 14);
  });
});

describe('a component of a module constant converts a constant of another type to a double', () => {
  it.each([
    ['vec2f64', 'vec2f64(f64(TENTH), f64(3))', '.x', Math.fround(0.1)],
    ['vec2f64', 'vec2f64(f64(COUNT) / 7., 1.)', '.x', 3 / 7],
    ['vec2f64', 'vec2f64(sqrt(f64(COUNT)), 1.)', '.x', Math.sqrt(3)],
    ['vec2f64', 'vec2f64(f64(f32(0.1)), 1.)', '.x', Math.fround(0.1)],
    ['vec3f64', '-vec3f64(f64(ON), f64(TOP), 1.)', '.y', -4294967295],
    ['array<f64, 2>', '[f64(TENTH), D * f64(COUNT)]', '[1]', 0.1 * 3],
    ['array<vec2f64, 2>', '[vec2f64(f64(TENTH)), vec2f64(D, 1.)]', '[0].y', Math.fround(0.1)],
    ['mat2<f64>', 'mat2<f64>(f64(TENTH), 0., 0., 1.)', '[0].x', Math.fround(0.1)],
    ['Point', '{ x: f64(TENTH), y: 1. }', '.x', Math.fround(0.1)],
    ['vec2f64', 'vec2f64(f64(i32(f32(2.5) * 3.)), 1.)', '.x', 7],
    ['vec2f64', 'vec2f64(1., f64(u32(f64(TENTH) * 25.)))', '.y', 2],
    ['array<f64, 2>', '[f64(i32(f64(TOP) - 4294967290.)), 1.]', '[0]', 5],
    ['Point', '{ x: f64(i32(D * 25.)), y: 1. }', '.x', 2],
  ] as const)('%s = %s', (type, value, read, want) => {
    const { result } = bothTake(`"use typeshade";
interface Point { x: f64; y: f32 }
const TENTH: f32 = 0.1;
const COUNT = countOneBits(7);
const TOP: u32 = 4294967295;
const ON = true;
const D: f64 = 0.1;
const K: ${type} = ${value};
export function k(): f64 { return K${read}; }
`);
    expect(result.eval('k', [])).toBe(want);
    for (const flavor of ['float', 'integer'] as const) {
      const lowered = fp64Lower(result.module, { flavor });
      expect(compileModule(lowered, { precision: 'f32' }).fns.k!()).toEqual(splitF64(want));
      expect(emitModule(result.module, { fp64Flavor: flavor })).not.toMatch(/^const .*df64_/m);
    }
  });
});

describe('a module constant whose double has no pair of finite words is computed by its reader', () => {
  it.each([
    ['vec2f64', 'vec2f64(1., 2.) / vec2f64(0., 1.)', [Infinity, 2]],
    ['vec2f64', 'vec2f64(1., 2.) / f64(0.)', [Infinity, Infinity]],
    ['vec2f64', 'vec2f64(1., 2.) / 0.', [Infinity, Infinity]],
    ['vec2f64', 'vec2f64(1., 2.) % f64(0.)', [NaN, NaN]],
    ['vec2f64', 'vec2f64(1. / 0., 1.)', [Infinity, 1]],
    ['mat2<f64>', 'mat2<f64>(f64(1.) / f64(0.), 0., 0., 1.)', [Infinity, 0, 0, 1]],
    ['array<f64, 2>', '[f64(1.) / f64(0.), 1.]', [Infinity, 1]],
    ['vec2f64', 'log(vec2f64(0., 1.))', [-Infinity, 0]],
    ['vec2f64', 'vec2f64(1e30, 1.) * 1e30', [1e30 * 1e30, 1e30]],
    ['array<f64, 2>', '[f64(1e30) * 1e30, 1.]', [1e30 * 1e30, 1]],
    ['f32', 'f32(f64(1e30) * 1e30)', 1e30 * 1e30],
    ['vec2', 'vec2(vec2f64(1e30, 1.) * 1e30)', [1e30 * 1e30, 1e30]],
  ] as const)('%s = %s', (type, value, want) => {
    const { result } = bothTake(`"use typeshade";
const K: ${type} = ${value};
export function k(): ${type} { return K; }
`);
    expect(result.eval('k', [])).toEqual(want as number | number[]);
    for (const fp64Flavor of ['float', 'integer'] as const) {
      const wgsl = emitModule(result.module, { fp64Flavor });
      const glsl = emitGlslModule(result.module, undefined, { fp64Flavor });
      for (const text of [wgsl, glsl]) {
        expect(text).not.toMatch(/^const [^(]*\bK\b/m);
        expect(text).toMatch(/_k_K(: [^=]*)? = [^\n]*df64_/);
      }
    }
  });
});

describe('a module constant that converts a double is a value, and what is around it stays', () => {
  it.each([
    ['f32', 'f32(f64(0.1) * 3.)', 'const K: f32 = 0.30000000000000004;'],
    ['f32', 'f32(f64(0.1) * 3.) * 2.', 'const K: f32 = 0.6000000000000001;'],
    ['f32', 'f32(ODD) - 16777216.', 'const K: f32 = (16777216.0 - 16777216.0);'],
    ['f32', 'f32(length(vec2f64(3., 4.)))', 'const K: f32 = 5.0;'],
    ['f32', 'f32(sqrt(f64(2.)))', 'const K: f32 = 1.4142135381698608;'],
    [
      'f32',
      'sin(f32(0.5)) + f32(sqrt(f64(2.)))',
      'const K: f32 = (sin(0.5) + 1.4142135381698608);',
    ],
    [
      'f32',
      'sin(0.5) + f32(sqrt(f64(2.)))',
      'const K: f32 = (0.479425538604203 + 1.4142135381698608);',
    ],
    ['i32', 'i32(f64(7.5) * 2.)', 'const K: i32 = 15;'],
    ['i32', 'i32(f64(SEVEN) * 10.)', 'const K: i32 = 6;'],
    ['u32', 'u32(f64(SEVEN) + 7.) + 1', 'const K: u32 = (7u + 1u);'],
    ['bool', 'bool(f64(7.5))', 'const K: bool = true;'],
    ['vec2', 'vec2(vec2f64(1., 2.) / 2.)', 'const K: vec2<f32> = vec2<f32>(0.5, 1.0);'],
    [
      'vec2',
      'vec2(vec2f64(ODD, 0.1))',
      'const K: vec2<f32> = vec2<f32>(16777216.0, 0.10000000149011612);',
    ],
    ['vec2i', 'vec2i(vec2f64(7.5, -8.5) * 2.)', 'const K: vec2<i32> = vec2<i32>(15, -17);'],
    ['vec2u', 'vec2u(vec2f64(7.5, 8.5))', 'const K: vec2<u32> = vec2<u32>(7u, 8u);'],
    ['vec2b', 'vec2b(vec2f64(0., 0.5))', 'const K: vec2<bool> = vec2<bool>(false, true);'],
    [
      'mat2',
      'mat2(mat2<f64>(1., 2., 3., 4.) * 2.)',
      'const K: mat2x2<f32> = mat2x2<f32>(vec2<f32>(2.0, 4.0), vec2<f32>(6.0, 8.0));',
    ],
    ['vec2', 'sin(vec2(vec2f64(1., 2.) / 4.))', 'const K: vec2<f32> = sin(vec2<f32>(0.25, 0.5));'],
  ] as const)('%s = %s', (type, value, declared) => {
    const { result } = bothTake(`"use typeshade";
const ODD: f64 = 16777217.;
const SEVEN: f32 = 0.7;
const K: ${type} = ${value};
export function k(): f32 { const x = K; return 1.; }
export function kept(): ${type} { return K; }
`);
    expect(result.wgsl).toContain(declared);
    expect(result.wgsl).not.toContain('df64_');
  });

  it('leaves the f32 part to the shader when it has a run-time form', () => {
    const { result } = bothTake(`"use typeshade";
const K: vec2 = vec2(vec2f64(1., 2.) / 2.) + exp(100.);
export function k(): vec2 { return K; }
`);
    expect(result.wgsl).not.toMatch(/const K\b/);
    expect(result.wgsl).toContain('(vec2<f32>(0.5, 1.0) + exp(');
  });
});
