// Verifies: Rule 12.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 12.7, Rule 2.1 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'vitest';
import { isVariableStatement } from 'typescript/ast/is';
import { compile } from '../compiler/ts/compile.js';
import { TypeshadeHost } from './host.js';
import { GPU_BRAND_TAGS } from './ambient.js';
import { SUPPORTED_TYPE_NAMES } from '../compiler/ts/type-map.js';
import { URI, diagnosticsOf, typeScriptDiagnosticsOf, entry } from './diagnostics-fixtures.js';

function brandTagsOf(typeNames: readonly string[]): string[] {
  const source =
    '"use typeshade"\n' +
    typeNames.map((name, i) => `declare const value${i}: ${name}`).join('\n') +
    '\n';
  const host = new TypeshadeHost();
  host.openDocument(URI, source);
  const service = ts.createLanguageService(host, ts.createDocumentRegistry());
  const program = service.getProgram()!;
  const checker = program.getTypeChecker();
  const tags = new Set<string>();
  program.getSourceFile(URI)!.forEachChild((node) => {
    if (!isVariableStatement(node)) return;
    for (const declaration of node.declarationList.declarations) {
      for (const property of checker.getTypeAtLocation(declaration.name).getProperties()) {
        const tag = /^__@(.+)@\d+$/.exec(property.getName())?.[1];
        if (tag !== undefined) tags.add(tag);
      }
    }
  });
  return [...tags].sort();
}

const VECTOR_AND_MATRIX_NAMES = SUPPORTED_TYPE_NAMES.filter((name) => /^(vec|mat)/.test(name));

const SCALAR_NAMES = SUPPORTED_TYPE_NAMES.filter((name) => !/^(vec|mat)/.test(name));

describe('GPU_BRAND_TAGS is exactly what SHADE_DTS brands vectors and matrices with', () => {
  it('equals the tag set of every vector and matrix type name the compiler supports', () => {
    expect(
      VECTOR_AND_MATRIX_NAMES.length,
      'no vector names resolved from type-map.ts',
    ).toBeGreaterThan(0);
    expect(brandTagsOf(VECTOR_AND_MATRIX_NAMES)).toEqual([...GPU_BRAND_TAGS].sort());
  });

  it('excludes the scalar and array brands, whose arithmetic TypeScript already accepts', () => {
    const other = brandTagsOf([...SCALAR_NAMES, 'array<f32>']);
    expect(other.length, 'the scalar and array brands should be readable').toBeGreaterThan(0);
    expect(other.filter((tag) => GPU_BRAND_TAGS.includes(tag))).toEqual([]);
  });
});

describe('a name declared with no type from vector arithmetic draws no TypeScript diagnostic', () => {
  const USES = `"use typeshade";
export function shade(n: vec3, l: vec3, albedo: vec3, d: f32): vec3 {
  const lit = albedo * d + albedo * 0.1;
  const a = normalize(lit);
  const b = dot(lit, n);
  const c = dot(n, lit);
  const e = max(lit, vec3(0.));
  const f = mix(n, lit, 0.5);
  const g = vec4(lit, 1.);
  const h = lit.x + lit.y;
  const i = lit.xy;
  let j: vec3 = lit;
  const k = lit;
  const m = normalize(k);
  const p = cross(lit, n);
  const r = clamp(lit, vec3(0.), vec3(1.));
  const s = length(lit) + distance(lit, n);
  const t = normalize(n * 2. - 1.);
  const u = dot(t, l);
  const w = (n * 2.).xy;
  return lit;
}
`;

  it('at a call, an assignment, a return and a swizzle', () => {
    expect(typeScriptDiagnosticsOf(USES)).toEqual([]);
    expect(diagnosticsOf(USES).filter((x) => x.severity === 'error')).toEqual([]);
  });

  const OPERATED_TYPES = [...VECTOR_AND_MATRIX_NAMES, 'mat2<f64>', 'mat3<f64>', 'mat4<f64>'];
  for (const type of OPERATED_TYPES) {
    it(`carries its type into a parameter of type ${type}`, () => {
      const operation = /^vec\db$/.test(type)
        ? 'a & a'
        : type.endsWith('<f64>')
          ? 'a * a'
          : 'a + a';
      const source = `"use typeshade"
function g(v: ${type}): ${type} {
  return v
}
export function f(a: ${type}): ${type} {
  const x = ${operation}
  return g(x)
}
`;
      expect(typeScriptDiagnosticsOf(source), source).toEqual([]);
      expect(diagnosticsOf(source), source).toEqual([]);
    });
  }

  it('keeps a TypeScript report for a name the compiler types as a scalar', () => {
    const source = entry('  const d = dot(a, b)\n  const p = cross(d, a)\n');
    expect(typeScriptDiagnosticsOf(source).map((x) => x.slice(0, 7))).toEqual(['TS2769:']);
  });

  it('keeps a TypeScript report for a name of the wrong shape', () => {
    const source = entry('  const w = a.xy * s\n  const p = cross(w, a)\n');
    expect(typeScriptDiagnosticsOf(source).map((x) => x.slice(0, 7))).toEqual(['TS2769:']);
  });

  it('leaves a bad swizzle of such a name to the compiler, which reports it once', () => {
    const source = entry('  const lit = a * s\n  const p = lit.w\n');
    expect(diagnosticsOf(source).map((x) => `${x.source} ${String(x.code)} ${x.message}`)).toEqual([
      'typeshade TS8022 .w out of range on vec3.',
    ]);
  });

  it('keeps TS2339 on a value TypeScript still types as a vector', () => {
    const source = entry('  const p = a.w\n');
    expect(typeScriptDiagnosticsOf(source).map((x) => x.slice(0, 7))).toEqual(['TS2339:']);
  });
});

describe('an operation other than arithmetic loses a vector type the same way', () => {
  const cases: Readonly<Record<string, string>> = {
    'a comparison returned as a mask':
      'export function f(a: vec3, b: vec3): vec3b {\n  return a < b\n}',
    'a comparison handed to a mask parameter':
      'function g(m: vec3b): bool {\n  return any(m)\n}\nexport function f(a: vec3, b: vec3): bool {\n  return g(a < b)\n}',
    'a comparison assigned to a mask':
      'export function f(a: vec3, b: vec3): vec3b {\n  let m = vec3b(false)\n  m = a < b\n  return m\n}',
    'a component of a comparison':
      'export function f(a: vec3, b: vec3): bool {\n  return (a < b).x\n}',
    'strict equality of two vectors':
      'export function f(a: vec3, b: vec3): vec3b {\n  return a === b\n}',
    'a comparison of two products':
      'function g(m: vec3b): bool {\n  return all(m)\n}\nexport function f(a: vec3, b: vec3): bool {\n  return g((a * 2.) < (b * 2.))\n}',
    'two masks combined':
      'export function f(a: vec3, b: vec3): vec3b {\n  return (a < b) & (b > a)\n}',
    'two masks combined as the condition of select':
      'export function f(a: vec3, b: vec3): vec3 {\n  return select(a, b, (a < b) & (b > a))\n}',
    'a logical not of a mask': 'export function f(c: vec3b): vec3b {\n  return !c\n}',
    'a bitwise and': 'export function f(a: vec3u, b: vec3u): vec3u {\n  return a & b\n}',
    'a shift': 'export function f(a: vec3u, b: vec3u): vec3u {\n  return a << b\n}',
    'a complement': 'export function f(a: vec3u): vec3u {\n  return ~a\n}',
    'a power': 'export function f(a: vec3, b: vec3): vec3 {\n  return a ** b\n}',
    'a matrix times a scaled vector':
      'function g(p: vec4): vec4 {\n  return p\n}\nexport function f(m: mat4, c: vec4): vec4 {\n  return g(m * (c * 2.))\n}',
  };
  for (const [name, body] of Object.entries(cases)) {
    it(`${name}: no diagnostic at all`, () => {
      const source = `"use typeshade"\n${body}\n`;
      expect(typeScriptDiagnosticsOf(source), source).toEqual([]);
      expect(diagnosticsOf(source), source).toEqual([]);
    });
  }

  it('reads & and | on two scalar booleans as the bool the compiler reads', () => {
    const bools = 'a: bool, b: bool, c: bool, x: f32';
    const programs = [
      'export function f(a: bool, b: bool): bool {\n  return a & b\n}',
      'export function f(a: bool, b: bool): bool {\n  const k = a | b\n  return k\n}',
      `export function f(${bools}): bool {\n  let k = false\n  k = a & b | c\n  return k\n}`,
      `export function f(${bools}): bool {\n  return (a & b) === c\n}`,
      `export function f(${bools}): bool {\n  return (x > 0.) & (a | b) && c\n}`,
      `export function f(${bools}): f32 {\n  return select(0., x, a & b)\n}`,
      `function g(k: bool): bool {\n  return !k\n}\nexport function f(${bools}): bool {\n  return g(a | b)\n}`,
      `class R {\n  ok: bool = false\n}\nexport function f(${bools}): bool {\n  const r = new R()\n  r.ok = a & b\n  return r.ok\n}`,
      `export function f(${bools}): u32 {\n  if (a | b) {\n    return u32(a & b)\n  }\n  return 0\n}`,
    ];
    for (const body of programs) {
      const source = `"use typeshade"\n${body}\n`;
      expect(compile(source).diagnostics, source).toEqual([]);
      expect(diagnosticsOf(source), source).toEqual([]);
    }
  });

  it("shows the compiler's refusal alone for ^ and a compound form on two booleans", () => {
    for (const [body, sentence] of [
      [
        'export function f(a: bool, b: bool): bool {\n  return a ^ b\n}',
        "TS8003 Cannot ^ bool: WGSL's ^ takes integers, not a bool. Write a !== b, which is the same.",
      ],
      [
        'export function f(a: bool, b: bool): bool {\n  let k = a\n  k &= b\n  return k\n}',
        'TS8003 Bitwise "&=" needs an i32 or u32 target, got bool.',
      ],
    ] as const) {
      const source = `"use typeshade"\n${body}\n`;
      expect(
        compile(source).diagnostics.map((d) => `${d.code} ${d.message}`),
        source,
      ).toEqual([sentence]);
      expect(
        diagnosticsOf(source).map((d) => `${String(d.code)} ${d.message}`),
        source,
      ).toEqual([sentence]);
    }
  });
});
