// Verifies: Rule 12.7

import { describe, it, expect } from 'vitest';
import { createTypeshadeLanguageService } from './service.js';
import { compile } from '../compiler/ts/compile.js';
import { spellShaderType } from './hover/spell-type.js';
import { MATH_MEMBER_DOCS, FUNCTION_DOCS } from './docs.js';
import { compileModuleJs } from '../core/cpu-codegen.js';
import {
  type ShaderType,
  f32T,
  i32T,
  u32T,
  boolT,
  f64T,
  vec3fT,
  vec3uT,
  vec3f64T,
  mat4x4fT,
  structT,
  arrayT,
  texture2dfT,
  texture2dArrayfT,
  texture2dMsfT,
  samplerT,
  voidT,
} from '../core/ir/types.js';

describe('spellShaderType', () => {
  const rows: readonly (readonly [ShaderType, string])[] = [
    [f32T, 'f32'],
    [i32T, 'i32'],
    [u32T, 'u32'],
    [boolT, 'bool'],
    [f64T, 'f64'],
    [vec3fT, 'vec3<f32>'],
    [vec3uT, 'vec3<u32>'],
    [vec3f64T, 'vec3<f64>'],
    [mat4x4fT, 'mat4x4<f32>'],
    [{ kind: 'mat', cols: 4, rows: 4, elem: 'f64' }, 'mat4x4<f64>'],
    [{ kind: 'mat', cols: 2, rows: 3, elem: 'f32' }, 'mat2x3<f32>'],
    [structT('Camera'), 'Camera'],
    [arrayT(f32T, 4), 'array<f32, 4>'],
    [arrayT(f32T), 'array<f32>'],
    [arrayT(vec3f64T, 2), 'array<vec3<f64>, 2>'],
    [texture2dfT, 'texture_2d<f32>'],
    [texture2dArrayfT, 'texture_2d_array<f32>'],
    [texture2dMsfT, 'texture_multisampled_2d<f32>'],
    [samplerT, 'sampler'],
    [voidT, 'void'],
  ];

  for (const [type, spelling] of rows) {
    it(`spells ${spelling}`, () => {
      expect(spellShaderType(type)).toBe(spelling);
    });
  }
});

describe('builtin JSDoc in hover', () => {
  const service = createTypeshadeLanguageService();

  it('mix function hover shows its documentation', () => {
    const source = '"use typeshade"\nexport function f(): f32 {\n  return mix(1., 2., 0.5)\n}\n';
    service.openDocument('/test.ts', source);
    const hover = service.getHover(
      '/test.ts',
      service.positionAt('/test.ts', source.indexOf('mix')),
    );
    expect(hover?.contents).toContain('a * (1 - t) + b * t');
  });

  it('Math.sin hover shows its documentation', () => {
    const source = '"use typeshade"\nexport function f(x: f32): f32 {\n  return Math.sin(x)\n}\n';
    service.openDocument('/test.ts', source);
    const hover = service.getHover(
      '/test.ts',
      service.positionAt('/test.ts', source.indexOf('sin')),
    );
    expect(hover?.contents).toContain('sine');
    expect(hover?.contents).toContain('radians');
  });

  it('TAU constant hover shows its documentation', () => {
    const source = '"use typeshade"\nexport const p = TAU\n';
    service.openDocument('/test.ts', source);
    const hover = service.getHover(
      '/test.ts',
      service.positionAt('/test.ts', source.indexOf('TAU')),
    );
    expect(hover?.contents).toContain('mathematical constant 2π');
  });

  it('vec3 constructor hover shows its documentation', () => {
    const source = '"use typeshade"\nexport function f(): vec3 {\n  return vec3(1., 2., 3.)\n}\n';
    service.openDocument('/test.ts', source);
    const hover = service.getHover(
      '/test.ts',
      service.positionAt('/test.ts', source.indexOf('vec3')),
    );
    expect(
      hover?.contents?.includes('Builds a `vec3`') ||
        hover?.contents?.includes('A three-component vector'),
    ).toBe(true);
  });

  it('smoothstep function hover shows its documentation', () => {
    const source =
      '"use typeshade"\nexport function f(x: f32): f32 {\n  return smoothstep(0., 1., x)\n}\n';
    service.openDocument('/test.ts', source);
    const hover = service.getHover(
      '/test.ts',
      service.positionAt('/test.ts', source.indexOf('smoothstep')),
    );
    expect(hover?.contents).toContain('Hermite interpolation');
  });
});

describe('pow: what the hover says of a negative x holds in both halves', () => {
  const source = `"use typeshade";
export function p(x: f32, y: f32): f32 {
  return x ** y;
}
export function mp(x: f32, y: f32): f32 {
  return Math.pow(x, y);
}
`;
  const compiled = compile(source);

  it('the compiler half: the oracle gives the values the hover names', () => {
    expect(compiled.diagnostics).toEqual([]);
    expect(MATH_MEMBER_DOCS.pow).toContain(
      "JavaScript's special values (`Math.pow(-2., 3.)` is -8 and `Math.pow(-2., 0.5)` is NaN)",
    );
    const js = compileModuleJs(compiled.module).fns;
    for (const name of ['p', 'mp']) {
      expect(compiled.eval(name, [-2, 3]), name).toBe(-8);
      expect(compiled.eval(name, [-2, 0.5]), name).toBeNaN();
      expect(js[name]!(-2, 3), name).toBe(-8);
      expect(js[name]!(-2, 0.5), name).toBeNaN();
    }
  });

  it('the editor half: the member hovers with the sentence, and none promises a GPU NaN', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/pow.ts', source);
    expect(service.getDiagnostics('/pow.ts')).toEqual([]);
    const hoverAt = (needle: string, plus = 0) =>
      service.getHover('/pow.ts', service.positionAt('/pow.ts', source.indexOf(needle) + plus))
        ?.contents;
    for (const [needle, plus] of [['Math.pow', 5]] as const) {
      const contents = hoverAt(needle, plus)?.replace(/\s+/g, ' ');
      expect(contents, needle).toContain(MATH_MEMBER_DOCS.pow);
      expect(contents, needle).toContain('GPU result is undefined');
      expect(contents, needle).toContain('when `x` is 1 and `y` is infinite');
      expect(contents, needle).toContain('when `x` is infinite and `y` is 0');
      expect(contents, needle).not.toContain('produces NaN');
    }
  });
});

describe('cbrt: a negative x has a negative root, in both halves (#614)', () => {
  const source = `"use typeshade";
export function mc(x: f32): f32 {
  return Math.cbrt(x);
}
`;
  const compiled = compile(source);

  it('the compiler half: the oracle gives the value the hover names', () => {
    expect(compiled.diagnostics).toEqual([]);
    expect(MATH_MEMBER_DOCS.cbrt).toContain('`Math.cbrt(-8.)` is -2.');
    const js = compileModuleJs(compiled.module).fns;
    for (const name of ['mc']) {
      expect(compiled.eval(name, [-8]), name).toBe(-2);
      expect(js[name]!(-8), name).toBe(-2);
    }
  });

  it('the editor half: the member hovers with the sentence, which names no undefined value', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/cbrt.ts', source);
    expect(service.getDiagnostics('/cbrt.ts')).toEqual([]);
    const hoverAt = (needle: string, plus = 0) =>
      service.getHover('/cbrt.ts', service.positionAt('/cbrt.ts', source.indexOf(needle) + plus))
        ?.contents;
    for (const [needle, plus] of [['Math.cbrt', 5]] as const) {
      const contents = hoverAt(needle, plus)?.replace(/\s+/g, ' ');
      expect(contents, needle).toContain(MATH_MEMBER_DOCS.cbrt);
      expect(contents, needle).toContain('sign(x) * pow(abs(x), 1/3)');
      expect(contents, needle).not.toContain('For a negative `x`');
      expect(contents, needle).not.toContain('NaN');
    }
  });
});

describe('domain edges: what the hover says outside a domain holds in both halves', () => {
  const source = `"use typeshade";
export function fasin(x: f32): f32 {
  return asin(x);
}
export function facos(x: f32): f32 {
  return acos(x);
}
export function facosh(x: f32): f32 {
  return acosh(x);
}
export function fatanh(x: f32): f32 {
  return atanh(x);
}
export function fnormalize(v: vec3): vec3 {
  return normalize(v);
}
export function fmin(a: f32, b: f32): f32 {
  return min(a, b);
}
export function fmax(a: f32, b: f32): f32 {
  return max(a, b);
}
`;
  const compiled = compile(source);

  it('the compiler half: the oracle gives the values the hover names', () => {
    expect(compiled.diagnostics).toEqual([]);
    const js = compileModuleJs(compiled.module).fns;
    const both = (name: string, args: unknown[]) => [
      compiled.eval(name, args as never),
      js[name]!(...(args as never[])),
    ];
    for (const [name, x] of [
      ['fasin', 2],
      ['fasin', -2],
      ['facos', 2],
      ['facos', -2],
      ['facosh', 0.5],
      ['fatanh', 2],
      ['fatanh', -2],
    ] as const) {
      for (const value of both(name, [x])) expect(value, `${name}(${x})`).toBeNaN();
    }
    for (const value of both('fatanh', [1])) expect(value).toBe(Infinity);
    for (const value of both('fatanh', [-1])) expect(value).toBe(-Infinity);
    for (const value of both('fnormalize', [[0, 0, 0]])) {
      for (const component of value as number[]) expect(component).toBeNaN();
    }
    for (const name of ['fmin', 'fmax']) {
      for (const value of both(name, [NaN, 1])) expect(value, name).toBe(1);
      for (const value of both(name, [1, NaN])) expect(value, name).toBe(1);
    }
  });

  it('the editor half: each function hovers with its sentence, and none promises a GPU result there', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/domain.ts', source);
    expect(service.getDiagnostics('/domain.ts')).toEqual([]);
    for (const name of ['asin', 'acos', 'acosh', 'atanh', 'normalize', 'min', 'max'] as const) {
      const needle = `return ${name}(`;
      const contents = service
        .getHover(
          '/domain.ts',
          service.positionAt('/domain.ts', source.indexOf(needle) + 'return '.length),
        )
        ?.contents.replace(/\s+/g, ' ');
      expect(contents, name).toContain(FUNCTION_DOCS[name].replace(/\s+/g, ' '));
      expect(contents, name).toContain('the GPU result is undefined');
      expect(contents, name).not.toMatch(/Returns `NaN`|produces NaN|the other is returned/);
    }
  });
});
