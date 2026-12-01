// Verifies: Rule 12.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 2.1
import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { analyzeSourceFile, createTypeshadeLanguageServiceWith } from './service.js';
import { getTypeScriptDiagnostics, mergeDiagnostics } from './diagnostics.js';
import { compile } from '../compiler/ts/compile.js';
import { TypeshadeHost } from './host.js';
import { GPU_BRAND_TAGS } from './ambient.js';
import { SUPPORTED_TYPE_NAMES } from '../compiler/ts/type-map.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import type { TypeshadeDiagnostic } from './types.js';

const URI = 'a.ts';

describe('Bun names share the compiler refusal across both halves', () => {
  const source = (body: string): string =>
    `"use typeshade"; export function run(): f32 { ${body} }`;
  it.each([
    ['value', 'return Bun;', 'TS8022', 'Unknown identifier "Bun".'],
    ['member', 'return Bun.version;', 'TS8022', 'Unknown identifier "Bun".'],
    [
      'call',
      'return Bun();',
      'TS8004',
      'Unknown function "Bun". Declare it in this file, or import it from another shader module.',
    ],
    [
      'type',
      'const x: Bun = 1.; return 1.;',
      'TS8002',
      'Unknown type "Bun". Declare it in this file, or import it from another shader module.',
    ],
  ])('%s keeps one compiler sentence at the authored name', (_name, body, code, message) => {
    const text = source(body!);
    const expected = { code, message, start: text.indexOf('Bun'), length: 3 };
    expect(
      compile(text).diagnostics.map(({ code, message, start, length }) => ({
        code,
        message,
        start,
        length,
      })),
    ).toEqual([expected]);
    expect(
      diagnosticsOf(text).map(({ code, message, span }) => ({ code, message, ...span })),
    ).toEqual([expected]);
    expect(typeScriptHalfOf(text).map((d) => d.code)).toEqual([2868]);
  });

  it('keeps a separate unknown name', () => {
    const text = source('return Bun + missing;');
    const expected = [
      ['TS8022', 'Unknown identifier "Bun".'],
      ['TS8022', 'Unknown identifier "missing".'],
    ];
    expect(compile(text).diagnostics.map((d) => [d.code, d.message])).toEqual(expected);
    expect(diagnosticsOf(text).map((d) => [d.code, d.message])).toEqual(expected);
  });

  it('accepts an authored local called Bun in both halves', () => {
    const text = source('const Bun: f32 = 2.; return Bun;');
    const compiled = compile(text);
    expect(compiled.diagnostics).toEqual([]);
    expect(diagnosticsOf(text)).toEqual([]);
    expect(compiled.eval('run', [])).toBe(2);
  });

  it.each([
    'new Bun()',
    'new Bun.member()',
    'new (Bun)()',
    'new Unknown<Bun>()',
    'new Unknown(Bun)',
    'new Unknown<Bun>(Bun)',
    'new Bun(Bun)',
    'new Bun.member(Bun)',
  ])('%s merges the target and keeps independent argument errors', (expression) => {
    const text = source(`const x = ${expression}; return 1.;`);
    const name = expression.includes('Unknown') ? 'Unknown' : 'Bun';
    const expected = [
      {
        code: 'TS8022',
        message: `Unknown identifier "${name}".`,
        start: text.indexOf(expression),
        length: expression.length,
      },
    ];
    if (expression.includes('<Bun>'))
      expected.push({
        code: 'TS8002',
        message:
          'Unknown type "Bun". Declare it in this file, or import it from another shader module.',
        start: text.indexOf('<Bun>') + 1,
        length: 3,
      });
    expect(
      compile(text).diagnostics.map(({ code, message, start, length }) => ({
        code,
        message,
        start,
        length,
      })),
    ).toEqual(expected);
    const editor = diagnosticsOf(text);
    expect(
      editor
        .filter((d) => d.source === 'typeshade')
        .map(({ code, message, span }) => ({ code, message, ...span })),
    ).toEqual(expected);
    const retained = editor.filter((d) => d.source === 'typescript');
    const argument = expression.endsWith('(Bun)');
    const unmerged = typeScriptHalfOf(text);
    expect(retained).toEqual(
      argument ? unmerged.filter((d) => d.span.start === text.lastIndexOf('Bun')) : [],
    );
    if (argument)
      expect(retained).toMatchObject([
        { code: 2868, span: { start: text.lastIndexOf('Bun'), length: 3 } },
      ]);
  });

  for (const code of [2867, 2868]) {
    const text = source('return Bun;');
    const analysis = compileTsSource(text, { emit: false });
    const start = text.indexOf('Bun');
    const diagnostic: TypeshadeDiagnostic = {
      uri: URI,
      source: 'typescript',
      code,
      severity: 'error',
      message: 'Bun needs host typings.',
      span: { start, length: 3 },
      range: { start: { line: 0, character: start }, end: { line: 0, character: start + 3 } },
    };
    const compiler: TypeshadeDiagnostic = {
      ...diagnostic,
      source: 'typeshade',
      code: 'TS8022',
      message: 'Unknown identifier "Bun".',
    };
    const merged = (t = diagnostic, c = compiler) =>
      mergeDiagnostics(analysis.sourceFile, [t], [c], analysis, undefined);
    it(`merges TS${code} only at the same name`, () => {
      expect(merged()).toEqual([compiler]);
    });
    it.each([
      ['different start', { span: { start: start - 1, length: 4 } }],
      ['longer span', { span: { start, length: 4 } }],
      ['other document', { uri: 'other.ts' }],
      ['warning', { severity: 'warning' as const }],
      ['other refusal', { code: 'TS8003' }],
    ] as const)(`keeps TS${code} beside a %s`, (_name, patch) => {
      expect(merged(diagnostic, { ...compiler, ...patch })).toHaveLength(2);
    });
    it(`keeps TS${code} without a compiler refusal`, () => {
      expect(mergeDiagnostics(analysis.sourceFile, [diagnostic], [], analysis, undefined)).toEqual([
        diagnostic,
      ]);
    });
    it(`keeps a TS${code} warning`, () => {
      expect(merged({ ...diagnostic, severity: 'warning' })).toHaveLength(2);
    });
  }
});

function diagnosticsOf(source: string, merge = true): readonly TypeshadeDiagnostic[] {
  const service = createTypeshadeLanguageServiceWith({}, analyzeSourceFile, { merge });
  service.openDocument(URI, source);
  return service.getDiagnostics(URI);
}

function typeScriptHalfOf(source: string): readonly TypeshadeDiagnostic[] {
  return diagnosticsOf(source, false).filter((d) => d.source === 'typescript');
}

function typeScriptDiagnosticsOf(source: string): string[] {
  return typeScriptHalfOf(source).map((d) => `TS${d.code}: ${d.message}`);
}

const entry = (
  body: string,
  signature = 'v: vec3, s: f32, a: vec3, b: vec3, c: vec4, m: mat4',
): string => `"use typeshade"\nexport function f(${signature}): void {\n${body}\n}\n`;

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

describe('a program that is genuinely wrong still reports', () => {
  it('v * "x" keeps the TypeScript diagnostic about the string operand', () => {
    const source = '"use typeshade"\nexport function f(v: vec3): vec3 {\n  return v * "x"\n}\n';
    expect(typeScriptHalfOf(source).some((d) => d.code === 2363)).toBe(true);
  });

  it('1 * "x", with no vector anywhere, is untouched', () => {
    const source = '"use typeshade"\nexport function f(): f32 {\n  return 1 * "x"\n}\n';
    expect(typeScriptHalfOf(source).some((d) => d.code === 2363)).toBe(true);
  });

  it('a vector assigned into a scalar keeps TS2322', () => {
    const source =
      '"use typeshade"\nexport function f(v: vec3): f32 {\n  let n: f32 = v\n  return n\n}\n';
    expect(typeScriptHalfOf(source).some((d) => d.code === 2322)).toBe(true);
  });
});

describe('the compiler front end stays the authority on what combines with what', () => {
  it('vec3(1.) + vec2(1.) is reported once, by the compiler', () => {
    const source =
      '"use typeshade"\nexport function f(): vec3 {\n  return vec3(1.) + vec2(1.)\n}\n';
    const diagnostics = diagnosticsOf(source);
    expect(typeScriptDiagnosticsOf(source), 'TypeScript would say this twice over').toEqual([]);
    expect(
      diagnostics.map((d) => `${d.source} ${d.code}`),
      'the editor should show exactly the compiler TYPE_MISMATCH',
    ).toEqual(['typeshade TS8003']);
  });
});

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
    if (!ts.isVariableStatement(node)) return;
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

describe('one mistake reads as one diagnostic across the two halves (Rule 12.4)', () => {
  const fn = (body: string, signature = 'x: f32, v: vec3, w: vec2', ret = 'f32'): string =>
    body.includes('function ')
      ? `"use typeshade"\n${body}\n`
      : `"use typeshade"\nexport function f(${signature}): ${ret} {\n${body}\n}\n`;
  const shown = (source: string): string[] =>
    diagnosticsOf(source).map((d) => `${d.source} ${String(d.code)}`);

  const cases: Readonly<Record<string, readonly [string, string]>> = {
    'a write to a const (TS2588)': [fn('  const y = x\n  y = 2.\n  return y'), 'typeshade TS8005'],
    'a write to a read-only resource (TS2588)': [
      'declare const u: uniform<f32>\nexport function f(): f32 {\n  u = 2.\n  return u\n}',
      'typeshade TS8005',
    ],
    'a write to a readonly field (TS2540)': [
      'class S {\n  readonly a: f32\n}\nexport function f(s: S): f32 {\n  let t = s\n  t.a = 1.\n  return t.a\n}',
      'typeshade TS8005',
    ],
    'one argument short (TS2554)': [
      'function g(a: f32, b: f32): f32 {\n  return a + b\n}\nexport function f(x: f32): f32 {\n  return g(x)\n}',
      'typeshade TS8019',
    ],
    'one argument too many (TS2554)': [
      'function g(a: f32): f32 {\n  return a\n}\nexport function f(x: f32): f32 {\n  return g(x, x)\n}',
      'typeshade TS8019',
    ],
    'a builtin one argument short (TS2554)': [fn('  return dot(v)'), 'typeshade TS8019'],
    'a Math member the compiler expands, an argument short (TS2554)': [
      fn('  return Math.hypot(x)'),
      'typeshade TS8003',
    ],
    'a Math member the compiler expands, an argument too many (TS2554)': [
      fn('  return Math.cbrt(x, x)'),
      'typeshade TS8003',
    ],
    'a vector constructor short of components (TS2769)': [
      fn('  return vec4(v)', 'v: vec3', 'vec4'),
      'typeshade TS8019',
    ],
    'an unknown name (TS2304)': [fn('  return colr'), 'typeshade TS8022'],
    'an unknown function (TS2304)': [fn('  return foo(x)'), 'typeshade TS8004'],
    'an unknown type (TS2304)': [
      'export function f(v: vec5): f32 {\n  return 1.\n}',
      'typeshade TS8002',
    ],
    'a name nothing declares, Date (TS2304)': [fn('  return Date.now()'), 'typeshade TS8022'],
    'a name of a later library (TS2583)': [fn('  const m = Map\n  return x'), 'typeshade TS8022'],
    'a name of the DOM (TS2584)': [fn('  const d = document\n  return x'), 'typeshade TS8022'],
    'a name of Node (TS2591)': [fn('  const d = process\n  return x'), 'typeshade TS8022'],
    'a function of Node (TS2591)': [fn('  const d = require("x")\n  return x'), 'typeshade TS8072'],
    'a type of Node (TS2591)': [
      'export function f(x: Buffer): f32 {\n  return 1.\n}',
      'typeshade TS8002',
    ],
    'a library type called (TS2693)': [fn('  return Number("1")'), 'typeshade TS8004'],
    'a library type read (TS2693)': [fn('  const o = Object\n  return x'), 'typeshade TS8022'],
    'a library type read through (TS2693)': [
      fn('  const k = Object.keys(x)\n  return x'),
      'typeshade TS8022',
    ],
    'a class base nothing declares (TS2304)': [
      'class C extends Date {\n  a: f32 = 1.\n}\nexport function f(x: f32): f32 {\n  return new C().a\n}',
      'typeshade TS8002',
    ],
    'an interface base nothing declares (TS2304)': [
      'interface I extends Date {\n  a: f32\n}\nexport function f(i: I): f32 {\n  return i.a\n}',
      'typeshade TS8002',
    ],
    'a new of a name nothing declares (TS2304)': [
      fn('  const d = new Date()\n  return x'),
      'typeshade TS8022',
    ],
    'a new of a WGSL constructor (TS7009)': [
      fn('  const d = new vec3f(1.)\n  return x'),
      'typeshade TS8035',
    ],
    'a new of an enum (TS2351)': [
      'enum E {\n  A = 1,\n}\nexport function f(x: f32): f32 {\n  const d = new E()\n  return x\n}',
      'typeshade TS8035',
    ],
    'a new of an interface (TS2693)': [
      'interface I {\n  a: f32\n}\nexport function f(x: f32): f32 {\n  const d = new I()\n  return x\n}',
      'typeshade TS8035',
    ],
    'a new of the library’s Symbol (TS2351)': [
      fn('  const d = new Symbol()\n  return x'),
      'typeshade TS8035',
    ],
    'a new through globalThis (TS7017)': [
      fn('  const d = new globalThis.Date()\n  return x'),
      'typeshade TS8022',
    ],
    'a new of an abstract class (TS2511)': [
      'abstract class B {\n  a: f32 = 1.\n}\nexport function f(x: f32): f32 {\n  const d = new B()\n  return x\n}',
      'typeshade TS8035',
    ],
    'a swizzle out of range (TS2339)': [fn('  return v.w'), 'typeshade TS8022'],
    'a swizzle out of range with a suggestion (TS2551)': [
      fn('  return v.xyzw', 'v: vec3', 'vec4'),
      'typeshade TS8022',
    ],
    'a field the struct does not declare (TS2339)': [
      'class S {\n  a: f32\n}\nexport function f(s: S): f32 {\n  return s.b\n}',
      'typeshade TS8022',
    ],
    'a scalar returned for a vector (TS2322)': [
      fn('  return length(v)', 'v: vec3', 'vec3'),
      'typeshade TS8003',
    ],
    'the second of two returns (TS2740)': [
      fn('  if (x > 0.) {\n    return v\n  }\n  return x', 'x: f32, v: vec3', 'vec3'),
      'typeshade TS8003',
    ],
    'a vector returned for an entry output struct (TS2741)': [
      '"use typeshade"\ninterface C {\n  color: location<0, vec4>;\n}\n@fragment export function fs(): C {\n  return vec4(1.)\n}',
      'typeshade TS8003',
    ],
    'a vector declared as a scalar (TS2322)': [
      fn('  let s: f32 = v\n  return s'),
      'typeshade TS8003',
    ],
    'an argument of the wrong size to a user function (TS2345)': [
      'function g(p: vec3): vec3 {\n  return p\n}\nexport function f(w: vec2): vec3 {\n  return g(w)\n}',
      'typeshade TS8003',
    ],
    'an argument of the wrong size to a math builtin (TS2345)': [
      fn('  return cross(v, w)', 'v: vec3, w: vec2', 'vec3'),
      'typeshade TS8036',
    ],
    'the same at an overloaded builtin (TS2769)': [
      fn('  return mix(v, w, 0.5)', 'v: vec3, w: vec2', 'vec3'),
      'typeshade TS8036',
    ],
    'a failed overload and the return it poisons (TS2769, TS2322)': [
      fn('  return max(v, w)', 'v: vec3, w: vec2', 'vec3'),
      'typeshade TS8036',
    ],
    'the same through a local declared with no type': [
      fn('  const c = max(v, w)\n  return c', 'v: vec3, w: vec2', 'vec3'),
      'typeshade TS8036',
    ],
    'a value from an unknown function, through an operation, into a constructor (TS2345)': [
      fn('  const c = lerp(v, vec3(1.), 0.5)\n  return vec4(c * x, 1.)', 'x: f32, v: vec3', 'vec4'),
      'typeshade TS8004',
    ],
    'the same into a declared local (TS2322)': [
      fn(
        '  const c = lerp(v, vec3(1.), 0.5)\n  const e: vec3 = c * 2.\n  return e',
        'v: vec3',
        'vec3',
      ),
      'typeshade TS8004',
    ],
    'the same returned (TS2322)': [
      fn('  const c = lerp(v, vec3(1.), 0.5)\n  return c * x', 'x: f32, v: vec3', 'vec3'),
      'typeshade TS8004',
    ],
    'the same swizzled through a second local (TS2339)': [
      fn(
        '  const c = lerp(v, vec3(1.), 0.5)\n  const m = c * x\n  return m.xy',
        'x: f32, v: vec3',
        'vec2',
      ),
      'typeshade TS8004',
    ],
    'the same as a builtin argument (TS2345)': [
      fn('  const c = lerp(v, vec3(1.), 0.5)\n  return cross(c * 2., v)', 'v: vec3', 'vec3'),
      'typeshade TS8004',
    ],
    'the same compared with a vector (TS2365)': [
      fn('  const c = lerp(v, vec3(1.), 0.5)\n  return (c * 2.) < v', 'v: vec3', 'vec3b'),
      'typeshade TS8004',
    ],
    'a value from an unknown field, through an operation (TS2322)': [
      '"use typeshade"\nclass Frame {\n  time: f32\n}\ndeclare const frame: uniform<Frame>\nexport function f(): vec3 {\n  const t = frame.tiem * 2.\n  const u: vec3 = t\n  return u\n}',
      'typeshade TS8022',
    ],
    'a value from a call one argument short, through an operation (TS2345)': [
      fn('  const c = clamp(x, 0.)\n  return vec4(c * 2., 1.)', 'x: f32', 'vec4'),
      'typeshade TS8019',
    ],
    'a scalar where a builtin wants the vector (TS2769, TS2322)': [
      fn('  return clamp(v, 0., 1.)', 'v: vec3', 'vec3'),
      'typeshade TS8036',
    ],
    'an unknown name TypeScript can correct (TS2552)': [
      fn('  return colr', 'color: f32'),
      'typeshade TS8022',
    ],
    'an unknown function TypeScript can correct (TS2552)': [
      fn('  return clmap(x, 0., 1.)'),
      'typeshade TS8004',
    ],
    'a field TypeScript can correct (TS2561)': [
      '"use typeshade"\ninterface C {\n  color: location<0, vec4>;\n}\n@fragment export function fs(): C {\n  return { colr: vec4(0.) };\n}',
      'typeshade TS8010',
    ],
    'a Math member TypeScript can correct (TS2551)': [
      fn('  return Math.sqr(x)'),
      'typeshade TS8022',
    ],
    'a method (TS2339)': [
      '"use typeshade"\nclass P {\n  x: f32;\n  len(): f32 {\n    return this.x;\n  }\n}\nexport function f(p: P): f32 {\n  return p.lne();\n}',
      'typeshade TS8035',
    ],
    'a name read above its declaration (TS2448)': [
      fn('  const z = q * 2.\n  const q = x\n  return z'),
      'typeshade TS8022',
    ],
    'a comparison of vectors of two sizes (TS2365, TS2322)': [
      fn('  return v < w', 'v: vec3, w: vec2', 'vec3b'),
      'typeshade TS8003',
    ],
    'a comparison of a vector and a scalar (TS2365, TS2322)': [
      fn('  return v < x', 'v: vec3, x: f32', 'vec3b'),
      'typeshade TS8003',
    ],
    'strict equality of vectors of two sizes (TS2367, TS2322)': [
      fn('  return v === w', 'v: vec3, w: vec2', 'vec3b'),
      'typeshade TS8003',
    ],
    'a logical not of a vector of floats (TS2322)': [
      fn('  return !v', 'v: vec3', 'vec3b'),
      'typeshade TS8003',
    ],
    'the uses of a local whose product the compiler refused (TS2339, TS2322)': [
      fn('  const t = v * w\n  const u = t * 2.\n  return u.x + t.y', 'v: vec3, w: vec2'),
      'typeshade TS8003',
    ],
    'a matrix of doubles scaled by a double (TS2322)': [
      fn('  const t = m * f64(2.)\n  return t', 'm: mat3<f64>', 'mat3<f64>'),
      'typeshade TS8003',
    ],
  };
  for (const [name, [body, only]] of Object.entries(cases)) {
    it(`${name}: ${only}`, () => {
      const source = body.startsWith('"use typeshade"') ? body : fn(body);
      expect(shown(source), source).toEqual([only]);
    });
  }

  it('each half still reports on its own when the halves are read unmerged', () => {
    const source = fn('  const y = x\n  y = 2.\n  return y');
    expect(
      diagnosticsOf(source, false)
        .map((d) => `${d.source} ${String(d.code)}`)
        .sort(),
    ).toEqual(['typescript 2588', 'typeshade TS8005']);
  });

  it('merges a new through a namespace of types, beside the refusal of its interface', () => {
    expect(
      shown(
        fn(
          'namespace N {\n  export interface I {\n    a: f32\n  }\n}\nexport function f(x: f32): f32 {\n  const d = new N.I()\n  return x\n}',
        ),
      ),
    ).toEqual(['typeshade TS8014', 'typeshade TS8035']);
  });

  it('keeps two mistakes as two diagnostics', () => {
    expect(shown(fn('  const f = x\n  f = clmap(f, 0., 1.)\n  return f'))).toEqual([
      'typeshade TS8005',
      'typeshade TS8004',
    ]);
  });

  it('keeps a second mistake that no failed value reaches', () => {
    expect(
      shown(
        fn(
          '  const c = lerp(v, vec3(1.), 0.5)\n  const bad: vec3 = x\n  return c',
          'x: f32, v: vec3',
          'vec3',
        ),
      ),
    ).toEqual(['typeshade TS8004', 'typeshade TS8003']);
  });

  it('keeps a typo inside a call to an unknown function as its own diagnostic', () => {
    expect(shown(fn('  return g(colr)'))).toEqual(['typeshade TS8004', 'typeshade TS8022']);
  });
});

describe("the editor shows the compiler's one diagnostic, at its span (both halves)", () => {
  const cases: Readonly<Record<string, readonly [string, string]>> = {
    'a value from an unknown function, through an operation': [
      '"use typeshade"\nexport function f(x: f32, v: vec3): vec4 {\n  const c = lerp(v, vec3(1.), 0.5)\n  return vec4(c * x, 1.)\n}\n',
      'TS8004 Unknown function "lerp". HLSL\'s lerp is mix here. @lerp',
    ],
    'a value from an unknown field, into a declared local': [
      '"use typeshade"\nclass Frame {\n  time: f32\n}\ndeclare const frame: uniform<Frame>\nexport function f(): vec3 {\n  const t = frame.tiem * 2.\n  const u: vec3 = t\n  return u\n}\n',
      'TS8022 Unknown field "tiem" on Frame. Did you mean "time"? @tiem',
    ],
    'a value from a call one argument short': [
      '"use typeshade"\nexport function f(x: f32): vec4 {\n  const c = clamp(x, 0.)\n  return vec4(c * 2., 1.)\n}\n',
      'TS8019 clamp expects 3 argument(s), got 2. @clamp(x, 0.)',
    ],
    'a scalar returned for a vector': [
      '"use typeshade"\nexport function f(v: vec3): vec3 {\n  return length(v)\n}\n',
      'TS8003 Function "f" return type mismatch: declared vec3, got f32. @return length(v)',
    ],
    'the second of two returns': [
      '"use typeshade"\nexport function f(x: f32, v: vec3): vec3 {\n  if (x > 0.) {\n    return v\n  }\n  return x\n}\n',
      'TS8003 Function "f" return type mismatch: declared vec3, got f32. @return x',
    ],
    'a vector returned for an entry output struct': [
      '"use typeshade"\ninterface C {\n  color: location<0, vec4>;\n}\n@fragment export function fs(): C {\n  return vec4(1.)\n}\n',
      'TS8003 Function "fs" return type mismatch: declared C, got vec4. @return vec4(1.)',
    ],
  };
  const at = (source: string, start: number, length: number): string =>
    source.slice(start, start + length);
  for (const [name, [source, only]] of Object.entries(cases)) {
    it(name, () => {
      const compiler = compileTsSource(source)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${String(d.code)} ${d.message} @${at(source, d.start, d.length)}`);
      const editor = diagnosticsOf(source).map(
        (d) => `${String(d.code)} ${d.message} @${at(source, d.span.start, d.span.length)}`,
      );
      expect(compiler, source).toEqual([only]);
      expect(editor, source).toEqual([only]);
    });
  }
});

describe("a GLSL or HLSL name in a construct the compiler refused is the compiler's sentence (#218)", () => {
  interface Name {
    readonly written: string;
    readonly twin: string;
    readonly expression?: string;
    readonly statement: string;
  }
  const names: Readonly<Record<string, Name>> = {
    'a callee that truncates': {
      written: 'fmod',
      twin: 'export function f(): f32 {\n  return fmod(1., 2.);\n}\n',
      expression: 'fmod(1., 2.)',
      statement: 'const v = fmod(1., 2.);',
    },
    'a callee with no name of its own to guess': {
      written: 'lerp',
      twin: 'export function f(): f32 {\n  return lerp(1., 2., 0.5);\n}\n',
      expression: 'lerp(1., 2., 0.5)',
      statement: 'const v = lerp(1., 2., 0.5);',
    },
    'a built-in value read': {
      written: 'gl_FragCoord',
      twin: '@fragment export function f(): vec4 {\n  return vec4(gl_FragCoord.x);\n}\n',
      expression: 'gl_FragCoord.x',
      statement: 'const v = gl_FragCoord.x;',
    },
    'a built-in value written': {
      written: 'gl_Position',
      twin: '@vertex export function f(): vec4 {\n  gl_Position = vec4(0.);\n  return vec4(0.);\n}\n',
      statement: 'gl_Position = vec4(0.);',
    },
    'an address space': {
      written: 'groupshared',
      twin: 'export function f(a: groupshared<f32>): f32 {\n  return 1.;\n}\n',
      statement: 'const t: groupshared<f32> = 1.;',
    },
  };
  const expressionIn: Readonly<Record<string, (x: string) => string>> = {
    'a list as const in a function body': (x) =>
      `export function f(): f32 {\n  const w = [${x}, 1.] as const;\n  return 1.;\n}\n`,
    'a for…of over a list': (x) =>
      `export function f(): f32 {\n  let s = 0.;\n  for (const v of [${x}]) {\n    s += v;\n  }\n  return s;\n}\n`,
    'an object spread': (x) =>
      `export function f(): f32 {\n  const o = { ...{ p: ${x} } };\n  return 1.;\n}\n`,
    'a typeof': (x) => `export function f(): f32 {\n  const t = typeof ${x};\n  return 1.;\n}\n`,
    'a delete': (x) =>
      `export function f(): f32 {\n  const o = { p: 1. };\n  delete o.p, ${x};\n  return 1.;\n}\n`,
    'a new Map': (x) =>
      `export function f(): f32 {\n  const m = new Map([[1, ${x}]]);\n  return 1.;\n}\n`,
  };
  const statementIn: Readonly<Record<string, (s: string) => string>> = {
    'a try block': (s) =>
      `export function f(): f32 {\n  try {\n    ${s}\n  } catch (e) {\n  }\n  return 1.;\n}\n`,
    'a catch block': (s) =>
      `export function f(): f32 {\n  try {\n  } catch (e) {\n    ${s}\n  }\n  return 1.;\n}\n`,
    'a finally block': (s) =>
      `export function f(): f32 {\n  try {\n  } finally {\n    ${s}\n  }\n  return 1.;\n}\n`,
    "a labelled loop's body": (s) =>
      `export function f(): f32 {\n  outer: for (let i = 0; i < 2; i++) {\n    ${s}\n    continue outer;\n  }\n  return 1.;\n}\n`,
  };

  const header = '"use typeshade"\n';
  const sorted = (lines: readonly string[]): string[] => [...lines].sort();
  const compiled = (source: string): string[] =>
    compile(source)
      .diagnostics.filter((d) => d.category === 'error')
      .map((d) => `${d.code} ${d.message} @${source.slice(d.start, d.start + d.length)}`);
  const shownAt = (source: string): string[] =>
    diagnosticsOf(source).map(
      (d) =>
        `${d.source} ${String(d.code)} ${d.message} @${source.slice(d.span.start, d.span.start + d.span.length)}`,
    );
  const said = (name: Name): string => {
    const errors = compiled(header + name.twin);
    expect(errors, name.written).toHaveLength(1);
    return errors[0]!;
  };

  const around: [string, string, string, () => string][] = [];
  for (const [kind, name] of Object.entries(names)) {
    if (name.expression !== undefined) {
      for (const [construct, make] of Object.entries(expressionIn)) {
        around.push([kind, construct, name.written, () => make(name.expression!)]);
      }
    }
    for (const [construct, make] of Object.entries(statementIn)) {
      around.push([kind, construct, name.written, () => make(name.statement)]);
    }
  }
  for (const [kind, construct, written, program] of around) {
    it(`${kind}, in ${construct}: the compiler's refusal of it, and its sentence for the name`, () => {
      const source = header + program();
      const name = names[kind]!;
      const sentence = said(name);
      const refusal = compiled(source);
      expect(refusal.length, source).toBeGreaterThan(0);
      expect(refusal, source).not.toContain(sentence);
      const editor = shownAt(source);
      expect(sorted(editor.filter((line) => line.startsWith('typeshade '))), source).toEqual(
        sorted([...refusal, sentence].map((line) => `typeshade ${line}`)),
      );
      expect(
        editor.filter((line) => line.startsWith('typescript ') && line.endsWith(`@${written}`)),
        source,
      ).toEqual([]);
    });
  }

  it('is the same sentence wherever the name is written, more than once, at each', () => {
    const source =
      header +
      'export function f(): f32 {\n  const w = [fmod(1., 2.), fmod(3., 2.)];\n  return 1.;\n}\n';
    const sentence = said(names['a callee that truncates']!);
    expect(shownAt(source).filter((line) => line.endsWith('@fmod'))).toEqual([
      `typeshade ${sentence}`,
      `typeshade ${sentence}`,
    ]);
  });

  it('reads a bare type the compiler does read once, in the sentence it gives', () => {
    const source = header + statementIn['a try block']!('const v: float3 = vec3(0.);');
    const twin = header + 'export function f(a: float3): f32 {\n  return 1.;\n}\n';
    const sentence = compiled(twin)[0]!;
    expect(sentence).toContain("HLSL's float3 is vec3 here.");
    expect(shownAt(source).filter((line) => line.endsWith('@float3'))).toEqual([
      `typeshade ${sentence}`,
    ]);
    expect(compiled(source).filter((line) => line.endsWith('@float3'))).toEqual([sentence]);
  });

  it('says nothing of a name the file declares', () => {
    const source =
      header +
      'function lerp(a: f32, b: f32, t: f32): f32 {\n  return a + (b - a) * t;\n}\n' +
      statementIn['a try block']!('const v = lerp(1., 2., 0.5);');
    expect(compiled(source).map((line) => line.split(' ')[0])).toEqual(['TS8013']);
    expect(shownAt(source).map((line) => line.split(' ').slice(0, 2).join(' '))).toEqual([
      'typeshade TS8013',
    ]);
  });

  it("keeps TypeScript's own report of a name the table does not have", () => {
    const source = header + statementIn['a try block']!('const v = colr + clmap(1., 0., 1.);');
    expect(
      shownAt(source)
        .filter((line) => line.startsWith('typescript '))
        .sort(),
    ).toEqual([
      "typescript 2304 Cannot find name 'colr'. @colr",
      "typescript 2552 Cannot find name 'clmap'. Did you mean 'clamp'? @clmap",
    ]);
  });

  it('leaves TypeScript to say a name in a program the compiler accepts', () => {
    const source =
      header + 'type A = groupshared<f32>;\n' + 'export function f(): f32 {\n  return 1.;\n}\n';
    expect(compiled(source)).toEqual([]);
    expect(shownAt(source)).toEqual([
      "typescript 2304 Cannot find name 'groupshared'. @groupshared",
    ]);
  });

  describe('the arguments of a generic the compiler refused at its name', () => {
    const inParameter = (type: string): string =>
      `${header}export function f(a: ${type}): f32 {\n  return 1.;\n}\n`;
    const sentenceOf = (type: string): string => {
      const errors = compiled(inParameter(type));
      expect(errors, type).toHaveLength(1);
      return errors[0]!;
    };

    it('is said for an address space inside another one, and inside an unknown generic', () => {
      for (const [type, outer, inner] of [
        ['groupshared<shared<f32>>', 'groupshared<f32>', 'shared<f32>'],
        ['foo<groupshared<f32>>', 'foo<f32>', 'groupshared<f32>'],
        ['foo<array<groupshared<f32>, 4>>', 'foo<f32>', 'groupshared<f32>'],
        ['foo<f32, groupshared<f32>>', 'foo<f32>', 'groupshared<f32>'],
      ] as const) {
        const source = inParameter(type);
        expect(compiled(source), type).toEqual([sentenceOf(outer)]);
        expect(
          sorted(shownAt(source).filter((line) => line.startsWith('typeshade '))),
          type,
        ).toEqual(
          sorted([sentenceOf(outer), sentenceOf(inner)].map((line) => `typeshade ${line}`)),
        );
        expect(
          shownAt(source).filter((line) => line.startsWith('typescript ')),
          type,
        ).toEqual([]);
      }
    });

    it('leaves TypeScript to say the arguments of a generic nothing refuses', () => {
      const unused = `${header}type A = foo<groupshared<f32>>;\nexport function f(): f32 {\n  return 1.;\n}\n`;
      expect(compiled(unused)).toEqual([]);
      expect(shownAt(unused)).toEqual([
        "typescript 2304 Cannot find name 'foo'. @foo",
        "typescript 2304 Cannot find name 'groupshared'. @groupshared",
      ]);
    });
  });
});

describe('a field that holds a function draws no TypeScript diagnostic (Rule 8.16)', () => {
  const cases: Readonly<Record<string, string>> = {
    'an expression body': `class A { k: f32 = 1.; f = (p: f32): f32 => p * this.k }`,
    'a block body with a local': `class A { k: f32 = 1.; f = (p: f32): f32 => { const d = p * this.k; return d } }`,
    'a function expression': `class A { k: f32 = 1.; f = function (this: A, p: f32): f32 { const d = p * this.k; return d } }`,
  };
  for (const [what, cls] of Object.entries(cases)) {
    it(what, () => {
      const source = `"use typeshade"\n${cls}\nexport function g(a: A): f32 { return a.f(2.) }\n`;
      expect(diagnosticsOf(source).map((d) => `${d.source} ${d.code}: ${d.message}`)).toEqual([]);
    });
  }
});

describe('a read of a module variable draws no TS2454 (TypeScript 5.7 and later)', () => {
  const compiled = (source: string): string[] =>
    compile(source).diagnostics.map((d) => `${d.code} ${d.message}`);

  const kernel =
    '"use typeshade"\n' +
    'declare const src: storage<array<f32>>\n' +
    'let tile: workgroup<array<f32, 64>>\n' +
    'let calls: u32\n' +
    '@compute([64, 1, 1]) export function k(lid: builtin<"local_invocation_id">): void {\n' +
    '  tile[lid.x] = src[lid.x] + f32(calls)\n' +
    '}\n';

  function withNeverAssigned(source: string, names: readonly string[]): string[] {
    const host = new TypeshadeHost();
    host.openDocument(URI, source);
    const service = ts.createLanguageService(host, ts.createDocumentRegistry());
    const sourceFile = service.getProgram()!.getSourceFile(URI)!;
    const body = sourceFile.text.indexOf('export function k');
    const added: ts.Diagnostic[] = names.flatMap((name) =>
      [...sourceFile.text.slice(body).matchAll(new RegExp(`\\b${name}\\b`, 'g'))].map((match) => ({
        file: sourceFile,
        start: body + match.index,
        length: name.length,
        code: 2454,
        category: ts.DiagnosticCategory.Error,
        messageText: `Variable '${name}' is used before being assigned.`,
      })),
    );
    expect(added.length, 'every name should be read in the entry point').toBeGreaterThanOrEqual(
      names.length,
    );
    const reporting: ts.LanguageService = {
      ...service,
      getSemanticDiagnostics: (fileName) => [...service.getSemanticDiagnostics(fileName), ...added],
    };
    return getTypeScriptDiagnostics(reporting, sourceFile, URI).map(
      (d) => `TS${d.code}: ${d.message}`,
    );
  }

  it('drops it on workgroup memory and on a per-invocation let nothing assigns', () => {
    expect(compiled(kernel), 'the compiler accepts the kernel').toEqual([]);
    expect(compile(kernel).wgsl).toContain('var<workgroup> tile: array<f32, 64>;');
    expect(compile(kernel).wgsl).toContain('var<private> calls: u32;');
    expect(withNeverAssigned(kernel, ['tile', 'calls'])).toEqual([]);
  });

  it('drops it on a per-invocation let, which starts at zero on GLSL ES 3.00 too', () => {
    const source =
      '"use typeshade"\n' +
      'class Acc { total: f32; count: u32 }\n' +
      'let calls: u32\n' +
      'let acc: Acc\n' +
      '@fragment export function k(uv: location<0, vec2>): vec4 {\n' +
      '  acc.total = uv.x\n' +
      '  return vec4(acc.total, f32(acc.count + calls), 0., 1.)\n' +
      '}\n';
    expect(compiled(source)).toEqual([]);
    const glsl = compile(source).glsl!.fragment;
    expect(glsl).toContain('uint calls = 0u;');
    expect(glsl).toContain('Acc acc = Acc(0.0, 0u);');
    expect(withNeverAssigned(source, ['calls', 'acc'])).toEqual([]);
  });

  it('leaves a local read before its first assignment to the compiler, which says TS8075', () => {
    const source =
      '"use typeshade"\n' +
      'declare const dst: storage<array<f32>, "read_write">\n' +
      'let tile: workgroup<array<f32, 64>>\n' +
      '@compute([64, 1, 1]) export function k(lid: builtin<"local_invocation_id">): void {\n' +
      '  tile[lid.x] = 1.\n' +
      '  let x: f32\n' +
      '  dst[lid.x] = x + tile[lid.x]\n' +
      '}\n';
    const said =
      'TS8075 "x" is read here before it is assigned on every path. Assign it before this ' +
      'read, or declare it with a value (Rule 7.6).';
    expect(compiled(source)).toEqual([said]);
    expect(typeScriptDiagnosticsOf(source)).toEqual([]);
    expect(diagnosticsOf(source).map((d) => `${String(d.code)} ${d.message}`)).toEqual([said]);
  });

  it('reads an unassigned local that shadows the workgroup name as the local', () => {
    const source =
      '"use typeshade"\n' +
      'declare const dst: storage<array<f32>, "read_write">\n' +
      'let tile: workgroup<array<f32, 64>>\n' +
      '@compute([64, 1, 1]) export function k(lid: builtin<"local_invocation_id">): void {\n' +
      '  let tile: f32\n' +
      '  dst[lid.x] = tile\n' +
      '}\n';
    expect(compiled(source)).toEqual([
      'TS8075 "tile" is read here before it is assigned on every path. Assign it before this ' +
        'read, or declare it with a value (Rule 7.6).',
    ]);
    expect(typeScriptDiagnosticsOf(source)).toEqual([]);
  });
});

describe('an override-sized workgroup array draws no TS2749', () => {
  it('accepts an override identifier as the outer array extent', () => {
    const source =
      '"use typeshade"\n' +
      'const WG_SIZE: override<u32> = 64;\n' +
      'let tile: workgroup<array<f32, WG_SIZE>>;\n' +
      '@compute([WG_SIZE]) export function k(lid: builtin<"local_invocation_id">): void {\n' +
      '  tile[lid.x] = 1.;\n' +
      '}\n';

    expect(compile(source).diagnostics).toEqual([]);
    expect(typeScriptDiagnosticsOf(source)).toEqual([]);
    expect(diagnosticsOf(source)).toEqual([]);
  });

  it('keeps TS2749 for a value used as a type outside the array extent', () => {
    const source = '"use typeshade"\n' + 'const frame: f32 = 1.;\n' + 'let bad: uniform<frame>;\n';

    expect(typeScriptHalfOf(source).some((diagnostic) => diagnostic.code === 2749)).toBe(true);
  });
});

describe("the _ of a phony assignment is the compiler's to judge (Rule 12.7)", () => {
  const said = (body: string): string[] =>
    diagnosticsOf(`"use typeshade"\n${body}\n`).map((d) => `${d.source} ${d.code}: ${d.message}`);

  it('_ = max(a, 1.) is clean, as it compiles', () => {
    expect(said('export function f(a: f32): f32 { _ = max(a, 1.); return a; }')).toEqual([]);
  });

  it('the phony statement inside a block, a loop and an arrow that returns nothing is clean', () => {
    expect(
      said(
        [
          'function g(x: f32): f32 { return x * 2.; }',
          'export function f(a: f32): f32 {',
          '  if (a > 0.) { _ = sqrt(a); }',
          '  for (let i = 0; i < 3; i++) { _ = g(a); }',
          '  const h = (x: f32) => _ = max(x, 1.);',
          '  h(a);',
          '  return a;',
          '}',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it("_ = a + 1. keeps the compiler's one refusal and no TS2304", () => {
    expect(said('export function f(a: f32): f32 { _ = a + 1.; return a; }')).toEqual([
      'typeshade TS8099: "_ = ..." drops the result of a call. "a + 1." is not one, so there is nothing to drop; remove the line.',
    ]);
  });

  it('a `_` read as a value, or written by any other operator, keeps TS2304', () => {
    const read = 'export function f(a: f32): f32 { const y = _; return a; }';
    const added = 'export function f(a: f32): f32 { _ += 1.; return a; }';
    for (const body of [read, added]) {
      expect(typeScriptDiagnosticsOf(`"use typeshade"\n${body}\n`)).toEqual([
        "TS2304: Cannot find name '_'.",
      ]);
    }
    expect(said(read)).toEqual(['typeshade TS8022: Unknown identifier "_".']);
    expect(said(added)).toEqual(['typeshade TS8022: Cannot assign to unknown name "_".']);
  });
});
