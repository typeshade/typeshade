// Verifies: Rule 12.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 12.7, Rule 2.1 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import {
  diagnosticsOf,
  typeScriptHalfOf,
  typeScriptDiagnosticsOf,
  entry,
} from './diagnostics-fixtures.js';

describe('vector and matrix arithmetic draws no TypeScript diagnostic (issue #21)', () => {
  const cases: Readonly<Record<string, string>> = {
    'a vector times a scalar': entry('  const p = v * s\n'),
    'two vectors added': entry('  const p = a + b\n'),
    'a swizzle times a float literal': entry('  const p = c.rgb * 0.5\n'),
    'a constructor times Math.PI': entry('  const p = vec4(0.) * Math.PI\n'),
    'a compound assignment': entry('  v *= 2.\n'),
    'a matrix times a vector': entry('  const p = m * c\n'),
    'a vector-annotated return of vector arithmetic':
      '"use typeshade"\nexport function f(v: vec3, s: f32): vec3 {\n  return v * s\n}\n',
    'a vector-annotated local of vector arithmetic':
      '"use typeshade"\nexport function f(a: vec3, b: vec3): vec3 {\n  let t: vec3 = a + b\n  return t\n}\n',
    'a scalar product added to a vector':
      '"use typeshade"\nexport function f(n: f32, v: vec2): vec2 {\n  return n * 3. + v\n}\n',
    'a vector added to a scalar product':
      '"use typeshade"\nexport function f(n: f32, v: vec2): vec2 {\n  return v + n * 3.\n}\n',
    'a parenthesized scalar product added to a vector':
      '"use typeshade"\nexport function f(n: f32, v: vec2): vec2 {\n  return (n * 3.) + v\n}\n',
  };
  for (const [name, source] of Object.entries(cases)) {
    it(`${name}: no TypeScript-sourced diagnostic`, () => {
      expect(typeScriptDiagnosticsOf(source), source).toEqual([]);
    });
  }
});

describe('vector arithmetic reaching a call draws no TypeScript diagnostic (issue #43)', () => {
  const cases: Readonly<Record<string, string>> = {
    'a constructor over a swizzle times a scalar':
      '"use typeshade"\nexport function f(c: vec4, k: f32): vec4 {\n  return vec4(c.rgb * k, c.a)\n}\n',
    'dot of a scaled vector, reported on the other argument':
      '"use typeshade"\nexport function f(a: vec3, b: vec3): f32 {\n  return dot(a * 2., b)\n}\n',
    'normalize of a vector times a scalar':
      '"use typeshade"\nexport function f(v: vec3, s: f32): vec3 {\n  return normalize(v * s)\n}\n',
    'a user function with a vector parameter':
      '"use typeshade"\nfunction g(p: vec3): vec3 {\n  return p\n}\nexport function f(v: vec3, s: f32): vec3 {\n  return g(v * s)\n}\n',
    'mix with a scaled vector in the middle':
      '"use typeshade"\nexport function f(a: vec3, b: vec3, t: f32): vec3 {\n  return mix(a, b * 0.5, t)\n}\n',
    'a product nested inside another call':
      '"use typeshade"\nexport function f(v: vec3, s: f32): vec4 {\n  return vec4(normalize(v * s), 1.)\n}\n',
    'a matrix times a vector handed a vector parameter':
      '"use typeshade"\nfunction g(p: vec4): vec4 {\n  return p\n}\nexport function f(m: mat4, c: vec4): vec4 {\n  return g(m * c)\n}\n',
    'dot of a matrix-vector product, reported on the other argument':
      '"use typeshade"\nexport function f(m: mat4, c: vec4, b: vec4): f32 {\n  return dot(m * c, b)\n}\n',
  };
  for (const [name, source] of Object.entries(cases)) {
    it(`${name}: no diagnostic at all, from TypeScript or the compiler`, () => {
      expect(typeScriptDiagnosticsOf(source), source).toEqual([]);
      expect(diagnosticsOf(source), source).toEqual([]);
    });
  }

  it('a rest parameter is measured by its element type', () => {
    const source =
      '"use typeshade"\nexport function f(v: vec3, w: vec3, s: f32): vec3 {\n  const a = array(v * s, w)\n  return a[1]\n}\n';
    expect(typeScriptDiagnosticsOf(source)).toEqual([]);
    expect(diagnosticsOf(source)).toEqual([]);
  });
});

describe('an argument that is not vector arithmetic still reports (issue #43)', () => {
  const stillReports = (source: string, code: number): void => {
    expect(
      typeScriptHalfOf(source).some((d) => d.code === code),
      source,
    ).toBe(true);
  };

  it('vec4(1., c.a) keeps its TypeScript report: two scalars are not a vec4', () => {
    stillReports(
      '"use typeshade"\nexport function f(c: vec4): vec4 {\n  return vec4(1., c.a)\n}\n',
      2769,
    );
  });

  it('a float literal handed a vector parameter keeps TS2345', () => {
    stillReports(
      '"use typeshade"\nfunction g(p: vec3): vec3 {\n  return p\n}\nexport function f(): vec3 {\n  return g(1.)\n}\n',
      2345,
    );
  });

  it('an f32 handed a vector parameter keeps TS2345', () => {
    stillReports(
      '"use typeshade"\nfunction g(p: vec3): vec3 {\n  return p\n}\nexport function f(x: f32): vec3 {\n  return g(x)\n}\n',
      2345,
    );
  });

  it('a vector of the wrong size keeps its TypeScript report', () => {
    stillReports(
      '"use typeshade"\nexport function f(a: vec3, b: vec2): f32 {\n  return dot(a, b)\n}\n',
      2769,
    );
  });

  it('a wrong-arity call still reports its own TS2554, not a filtered TS2345', () => {
    const source =
      '"use typeshade"\nfunction g(p: vec3): vec3 {\n  return p\n}\nexport function f(a: vec3, b: vec3): vec3 {\n  return g(a, b)\n}\n';
    stillReports(source, 2554);
    expect(typeScriptDiagnosticsOf(source).map((d) => d.split(':')[0])).toEqual(['TS2554']);
  });

  it('a vector handed a scalar parameter reports, even when another argument is a product', () => {
    stillReports(
      '"use typeshade"\nfunction h(a: f32, b: f32): f32 {\n  return a + b\n}\nexport function f(v: vec3, w: vec3, s: f32): f32 {\n  return h(v * s, w)\n}\n',
      2345,
    );
  });
});

describe('a wrong shape still reports when the call also does arithmetic (issue #43)', () => {
  const ARGUMENT_MISMATCH_CODES: ReadonlySet<string | number> = new Set([2345, 2769, 'TS8036']);
  const keepsReporting = (source: string): void => {
    expect(
      diagnosticsOf(source).some((d) => ARGUMENT_MISMATCH_CODES.has(d.code)),
      source,
    ).toBe(true);
  };

  const cases: Readonly<Record<string, string>> = {
    'dot of a scaled vec3 and a vec2':
      '"use typeshade"\nexport function f(a: vec3, b: vec2): f32 {\n  return dot(a * 2., b)\n}\n',
    'dot of a vec2 and a scaled vec3':
      '"use typeshade"\nexport function f(a: vec2, b: vec3): f32 {\n  return dot(a, b * 2.)\n}\n',
    'dot of a scaled vec3 and a vec3i':
      '"use typeshade"\nexport function f(a: vec3, b: vec3i): f32 {\n  return dot(a * 2., b)\n}\n',
    'distance of a scaled vec3 and a vec2':
      '"use typeshade"\nexport function f(a: vec3, b: vec2): f32 {\n  return distance(a * 2., b)\n}\n',
    'mix of a scaled vec3 with a vec2 at the end':
      '"use typeshade"\nexport function f(a: vec3, b: vec3, c: vec2): vec3 {\n  return mix(a * 0.5, b, c)\n}\n',
    'clamp of a scaled vec3 with a vec2 at the end':
      '"use typeshade"\nexport function f(a: vec3, b: vec3, c: vec2): vec3 {\n  return clamp(a * 2., b, c)\n}\n',
    'max of a scaled vec3 and a matrix':
      '"use typeshade"\nexport function f(a: vec3, m: mat4): vec3 {\n  return max(a * 2., m)\n}\n',
    'dot of a matrix-vector product and a vec2':
      '"use typeshade"\nexport function f(m: mat4, c: vec4, b: vec2): f32 {\n  return dot(m * c, b)\n}\n',
    'cross of a scaled vec2 and a vec3':
      '"use typeshade"\nexport function f(a: vec2, s: f32, b: vec3): vec3 {\n  return cross(a * s, b)\n}\n',
    'cross of a scaled vec3 and a vec2':
      '"use typeshade"\nexport function f(a: vec3, b: vec2): vec3 {\n  return cross(a * 2., b)\n}\n',
  };
  for (const [name, source] of Object.entries(cases)) {
    it(`${name}: keeps reporting the argument mismatch`, () => {
      keepsReporting(source);
    });
  }

  it('a fragment that mixes a vec3 with a vec2 is not clean in the editor', () => {
    keepsReporting(
      '"use typeshade"\n' +
        'interface VsOut {\n' +
        '  pos: builtin<"position">\n' +
        '  uv: location<0, vec2>\n' +
        '}\n' +
        '@fragment export function fs(vo: VsOut): vec4 {\n' +
        '  const c: vec3 = vec3(1., 0., 0.)\n' +
        '  return vec4(mix(c * 0.5, vo.uv, 0.5), 1.)\n' +
        '}\n',
    );
  });

  it('the same fragment with two vec3 is clean, so the guard is about the shape', () => {
    const source =
      '"use typeshade"\n' +
      'interface VsOut {\n' +
      '  pos: builtin<"position">\n' +
      '  uv: location<0, vec2>\n' +
      '}\n' +
      '@fragment export function fs(vo: VsOut): vec4 {\n' +
      '  const c: vec3 = vec3(1., 0., 0.)\n' +
      '  const d: vec3 = vec3(0., 1., 0.)\n' +
      '  return vec4(mix(c * 0.5, d, 0.5), 1.)\n' +
      '}\n';
    expect(diagnosticsOf(source).map((d) => `${d.source} ${d.code}: ${d.message}`)).toEqual([]);
  });
});
