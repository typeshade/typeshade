// Verifies: Rule 12.7, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { ambientService } from './ambient-fixtures.js';

describe('vector-with-scalar math shapes: exactly the ones both backends accept', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };
  const reports = (body: string): boolean =>
    diagnosticsOf(body).some(
      (d) => d.startsWith('typescript 2345') || d.startsWith('typescript 2769'),
    );

  describe('mix(vecN, vecN, scalar) is clean, for every f32 arity', () => {
    for (const [type, ctor] of [
      ['vec2', 'vec2(1., 2.)'],
      ['vec3', 'vec3(1., 2., 3.)'],
      ['vec4', 'vec4(1., 2., 3., 4.)'],
    ]) {
      it(`${type} endpoints with an f32 blend factor`, () => {
        expect(
          diagnosticsOf(
            `export function f(a: ${type}, b: ${type}, t: f32): ${type} {\n  return mix(a, b, t)\n}`,
          ),
        ).toEqual([]);
      });
      it(`${type} endpoints with a literal blend factor`, () => {
        expect(
          diagnosticsOf(
            `export function f(a: ${type}, b: ${type}): ${type} {\n  return mix(a, b, 0.5)\n}`,
          ),
        ).toEqual([]);
      });
      it(`${type} constructors with a computed blend factor`, () => {
        expect(
          diagnosticsOf(
            `export function f(t: f32): ${type} {\n  return mix(${ctor}, ${ctor}, t * 0.5 + 0.5)\n}`,
          ),
        ).toEqual([]);
      });
    }

    it('a swizzle pair from a uniform struct with a uniform-driven t', () => {
      expect(
        diagnosticsOf(
          'class U {\n  top: vec4\n  bottom: vec4\n  mix_bias: f32\n}\n' +
            'declare const u: uniform<U>\n' +
            'export function f(uv: vec2): vec4 {\n' +
            '  const t = uv.y + u.mix_bias\n' +
            '  return vec4(mix(u.bottom.rgb, u.top.rgb, t), 1.)\n' +
            '}',
        ),
      ).toEqual([]);
    });

    it('keeps the same-shape form: mix(vecN, vecN, vecN) and mix(f32, f32, f32)', () => {
      expect(
        diagnosticsOf(
          'export function f(a: vec3, b: vec3, t: vec3): vec3 {\n  return mix(a, b, t)\n}',
        ),
      ).toEqual([]);
      expect(
        diagnosticsOf('export function f(a: f32, b: f32, t: f32): f32 {\n  return mix(a, b, t)\n}'),
      ).toEqual([]);
      expect(
        diagnosticsOf(
          'export function f(a: vec3i, b: vec3i, t: vec3i): vec3i {\n  return mix(a, b, t)\n}',
        ),
      ).toEqual(['typeshade TS8036: mix takes an f32, or a vector of them; got vec3i.']);
    });
  });

  describe('a literal beside an f32 no longer settles T to the literal type', () => {
    it('smoothstep(0.3, 0.55, h) on an f32 h', () => {
      expect(
        diagnosticsOf('export function f(h: f32): f32 {\n  return smoothstep(0.3, 0.55, h)\n}'),
      ).toEqual([]);
    });
    it('step(horizon, y) on a literal-typed const', () => {
      expect(
        diagnosticsOf(
          'export function f(y: f32): f32 {\n  const horizon = 0.58\n  return step(horizon, y)\n}',
        ),
      ).toEqual([]);
    });
    it('max(0.3, h) on an f32 h', () => {
      expect(diagnosticsOf('export function f(h: f32): f32 {\n  return max(0.3, h)\n}')).toEqual(
        [],
      );
    });
    it('the same call nested in mix, which is how the twins write it', () => {
      expect(
        diagnosticsOf(
          'export function f(a: vec3, b: vec3, h: f32): vec3 {\n  return mix(a, b, smoothstep(0.3, 0.55, h))\n}',
        ),
      ).toEqual([]);
    });
  });

  describe('every shape a GPU compiler rejects still reports', () => {
    const rejectedByTint: Readonly<Record<string, string>> = {
      'clamp(vec3, f32, f32)':
        'export function f(a: vec3, lo: f32, hi: f32): vec3 {\n  return clamp(a, lo, hi)\n}',
      'step(vec3, f32)': 'export function f(a: vec3, s: f32): vec3 {\n  return step(a, s)\n}',
      'mix(vec3i, vec3i, i32)':
        'export function f(a: vec3i, b: vec3i, t: i32): vec3i {\n  return mix(a, b, t)\n}',
      'mix(vec3u, vec3u, u32)':
        'export function f(a: vec3u, b: vec3u, t: u32): vec3u {\n  return mix(a, b, t)\n}',
    };
    for (const [name, body] of Object.entries(rejectedByTint)) {
      it(`${name}: reported, because Tint reports it too`, () => {
        expect(reports(body), body).toBe(true);
      });
    }

    const wrongShape: Readonly<Record<string, string>> = {
      'dot(vec3, vec2)': 'export function f(a: vec3, b: vec2): f32 {\n  return dot(a, b)\n}',
      'mix(vec3, vec2, f32)':
        'export function f(a: vec3, b: vec2, t: f32): vec3 {\n  return mix(a, b, t)\n}',
      'mix(vec3, vec3, vec2)':
        'export function f(a: vec3, b: vec3, t: vec2): vec3 {\n  return mix(a, b, t)\n}',
      'mix(vec2, vec2, vec3)':
        'export function f(a: vec2, b: vec2, t: vec3): vec2 {\n  return mix(a, b, t)\n}',
      'mix(f32, vec3, f32): a scalar where a vector is required':
        'export function f(a: f32, b: vec3, t: f32): vec3 {\n  return mix(a, b, t)\n}',
      'mix(vec3, vec3i, f32): same arity, different element kind':
        'export function f(a: vec3, b: vec3i, t: f32): vec3 {\n  return mix(a, b, t)\n}',
    };
    for (const [name, body] of Object.entries(wrongShape)) {
      it(`${name}: reported`, () => {
        expect(reports(body), body).toBe(true);
      });
    }
  });
});

describe('vector arithmetic in a later argument stays clean (the callee-span TS2769)', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };

  it('max(a, b * 2.) with two vec3, the shape that measured this', () => {
    expect(
      diagnosticsOf('export function f(a: vec3, b: vec3): vec3 {\n  return max(a, b * 2.)\n}'),
    ).toEqual([]);
  });

  it('clamp(a, b * 2., c): arithmetic in the middle of three arguments', () => {
    expect(
      diagnosticsOf(
        'export function f(a: vec3, b: vec3, c: vec3): vec3 {\n  return clamp(a, b * 2., c)\n}',
      ),
    ).toEqual([]);
  });

  it('smoothstep(a, b, c * 2.): arithmetic in the last argument', () => {
    expect(
      diagnosticsOf(
        'export function f(a: vec3, b: vec3, c: vec3): vec3 {\n  return smoothstep(a, b, c * 2.)\n}',
      ),
    ).toEqual([]);
  });

  it('max(a, b * 2.) with a vec2 b still reports, so the span is not a licence', () => {
    expect(
      diagnosticsOf('export function f(a: vec3, b: vec2): vec3 {\n  return max(a, b * 2.)\n}'),
    ).not.toEqual([]);
  });

  const SAME_SHAPE_ARITY: Readonly<Record<string, number>> = {
    min: 2,
    max: 2,
    step: 2,
    mod: 2,
    atan2: 2,
    clamp: 3,
    smoothstep: 3,
    mix: 3,
    dot: 2,
    distance: 2,
    cross: 2,
    normalize: 1,
    abs: 1,
    sqrt: 1,
    floor: 1,
    fract: 1,
  };
  const SCALAR_RESULT: ReadonlySet<string> = new Set(['dot', 'distance']);

  it('every same-shape all-vector call is clean with arithmetic in any argument', () => {
    const reported: string[] = [];
    let calls = 0;
    for (const [name, arity] of Object.entries(SAME_SHAPE_ARITY)) {
      for (const vec of name === 'cross' ? ['vec3'] : ['vec2', 'vec3', 'vec4']) {
        for (let k = 0; k < arity; k++) {
          const params = Array.from({ length: arity }, (_, i) => `p${i}: ${vec}`).join(', ');
          const args = Array.from({ length: arity }, (_, i) =>
            i === k ? `p${i} * 2.` : `p${i}`,
          ).join(', ');
          const result = SCALAR_RESULT.has(name) ? 'f32' : vec;
          const body = `export function f(${params}): ${result} {\n  return ${name}(${args})\n}`;
          calls++;
          const diagnostics = diagnosticsOf(body);
          if (diagnostics.length > 0) reported.push(`${name}(${vec}) at ${k}: ${diagnostics[0]}`);
        }
      }
    }
    expect(calls).toBe(86);
    expect(reported).toEqual([]);
  });
});

describe('mix blend factors the GPU compilers refuse (#57)', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };

  const factor = (t: string): string =>
    `typeshade TS8036: mix takes this argument as vec3, the first argument's type, or as a scalar f32; got ${t}.`;
  const reported: Readonly<Record<string, readonly [string, readonly string[]]>> = {
    'mix(vec3, vec3, i32)': [
      'export function f(a: vec3, b: vec3, t: i32): vec3 {\n  return mix(a, b, t)\n}',
      [factor('i32')],
    ],
    'mix(vec3, vec3, u32)': [
      'export function f(a: vec3, b: vec3, t: u32): vec3 {\n  return mix(a, b, t)\n}',
      [factor('u32')],
    ],
    'mix(vec3, vec3, f64)': [
      'export function f(a: vec3, b: vec3, t: f64): vec3 {\n  return mix(a, b, t)\n}',
      [factor('f64')],
    ],
    'mix(vec3, vec3, vec2 * f32)': [
      'export function f(a: vec3, b: vec3, c: vec2): vec3 {\n  return mix(a, b, c * 2.)\n}',
      [factor('vec2')],
    ],
  };
  for (const [name, [body, expected]] of Object.entries(reported)) {
    it(`${name}: TS8036 on the factor`, () => {
      expect<unknown>(diagnosticsOf(body)).toEqual(expected);
    });
  }
});

describe('mix on f64 vectors: declared, and it emits', () => {
  for (const [type, ctor] of [
    ['vec2f64', 'df64_v2_mix'],
    ['vec3f64', 'df64_v3_mix'],
    ['vec4f64', 'df64_v4_mix'],
  ]) {
    it(`mix(${type}, ${type}, f32) is clean and emits ${ctor}`, () => {
      const service = ambientService();
      service.openDocument(
        'a.ts',
        '"use typeshade"\n' +
          `export function blend(a: ${type}, b: ${type}, t: f32): ${type} {\n` +
          '  return mix(a, b, t)\n' +
          '}\n',
      );
      expect(
        service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
      ).toEqual([]);
      const output = service.getCompiledOutput('a.ts', 'wgsl');
      expect(output?.diagnostics).toEqual([]);
      expect(output?.text ?? '').toContain(ctor);
    });
  }
});
