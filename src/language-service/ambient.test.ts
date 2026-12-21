// Verifies: Rule 12.7, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScriptKind } from 'typescript/ast';
import {
  isLiteralTypeNode,
  isStringLiteral,
  isTypeAliasDeclaration,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { createTypeshadeLanguageServiceWith, analyzeSourceFile } from './service.js';
import { flattenDiagnosticMessage } from 'typescript/sync';
import { LanguageSession } from './session/language-session.js';
import { AMBIENT_LIB_URI } from './session/program-paths.js';
import { request } from './session/request.js';
import { SHADE_DTS, WGSL_BUILTIN_NAMES, ATTRIBUTE_NAMES } from './ambient.js';
import { SHADE_FILES, exampleFile } from '../../examples/_example-file.js';
import { ambientService } from './ambient-fixtures.js';

const HERE = dirname(fileURLToPath(import.meta.url));

const SOT_FILE = join(HERE, '..', 'core', 'sot.ts');

const FUNCTION_FILE = join(HERE, '..', 'compiler', 'ts', 'lower', 'function.ts');

const STRUCTS_FILE = join(HERE, '..', 'compiler', 'ts', 'structs.ts');
const STRUCTS_DIR = join(HERE, '..', 'compiler', 'ts', 'structs');
const readStructs = (): string =>
  [
    readFileSync(STRUCTS_FILE, 'utf8'),
    ...readdirSync(STRUCTS_DIR)
      .filter((name) => name.endsWith('.ts'))
      .map((name) => readFileSync(join(STRUCTS_DIR, name), 'utf8')),
  ].join('\n');

const BUILTIN_CHECK_FILE = join(HERE, '..', 'compiler', 'ts', 'builtin-check.ts');

const SHADE_EXAMPLES = [...SHADE_FILES.entries()]
  .filter(([, f]) => !/^(?:hosts|path)\//.test(f))
  .map(([id]) => `${id}.shade.ts`)
  .sort();

const REQUIRED_EXAMPLES = [
  'compute-reduction-twin.shade.ts',
  'hello-camera.shade.ts',
  'hello-uniform-struct.shade.ts',
  'hello-uniform.shade.ts',
  'hello-vsin.shade.ts',
  'hello-vsout.shade.ts',
  'hello.shade.ts',
];

const EXPECTED_WARNINGS: Readonly<Record<string, readonly string[]>> = {
  'loop-on-cpu.shade.ts': [
    'typeshade TS8070: This loop runs on the CPU because it is an open loop',
    'typeshade TS8070: This loop runs on the CPU because line 23 returns from inside it',
    'typeshade TS8070: This loop runs on the CPU because line 34 writes "nearest"',
    'typeshade TS8070: This loop runs on the CPU because line 43 reads "out[i - 1]"',
    'typeshade TS8070: This loop runs on the CPU because line 50 calls "tally"',
    'typeshade TS8070: This loop runs on the CPU because line 57 calls console.log',
  ],
};

describe('SHADE_DTS: every .shade.ts example produces zero diagnostics', () => {
  it('reads a corpus that still holds every example this suite was built on', () => {
    for (const name of REQUIRED_EXAMPLES) {
      expect(SHADE_EXAMPLES, `${name} is missing from the examples corpus`).toContain(name);
    }
  });

  const readExample = (name: string): string | undefined => {
    try {
      return readFileSync(join(dirname(exampleFile('imported-noise')), name), 'utf8');
    } catch {
      return undefined;
    }
  };
  for (const name of SHADE_EXAMPLES) {
    it(`${name}: zero TypeScript diagnostics and zero TypeShade diagnostics`, () => {
      const text = readFileSync(exampleFile(name.replace('.shade.ts', '')), 'utf8');
      const service = createTypeshadeLanguageServiceWith(
        { readDocument: readExample },
        analyzeSourceFile,
        { merge: false },
      );
      service.openDocument(name, text);
      const diagnostics = service.getDiagnostics(name);
      const expected = EXPECTED_WARNINGS[name] ?? [];
      const got = diagnostics.map((d) => `${d.source} ${d.code}: ${d.message}`);
      expect(
        got.length,
        `${name} should compile clean under the ambient lib: ${got.join('; ')}`,
      ).toBe(expected.length);
      expected.forEach((start, i) => expect(got[i]).toContain(start));
    });
  }
});

describe("the library's prose says what its types do", () => {
  it('no longer calls a uniform or a read storage binding transparent', () => {
    expect(SHADE_DTS).not.toContain('Transparent for the same reason as `uniform<T>`');
    expect(SHADE_DTS).not.toContain('Transparent like `storage<T>`');
  });

  it('says what each wrapper resolves to now', () => {
    expect(SHADE_DTS).toContain('TRANSPARENT, which `uniform<T>` no longer is');
    expect(SHADE_DTS).toContain('TRANSPARENT, which `storage<T>` no longer is');
  });
});

describe('a list initializes an array in the editor, as it does in the compiler', () => {
  const helper = (body: string): string =>
    '"use typeshade"\n' + 'export function f(): f32 {\n' + `  ${body}\n` + '  return xs[0]\n}\n';

  it('reports nothing on a list of the declared size', () => {
    const service = ambientService();
    service.openDocument('a.ts', helper('const xs: array<f32, 3> = [1., 2., 3.]'));
    expect(
      service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
    ).toEqual([]);
  });

  it('still reports a list of the wrong size, which is what `length: N` buys', () => {
    const service = ambientService();
    service.openDocument('a.ts', helper('const xs: array<f32, 3> = [1., 2.]'));
    expect(
      service.getDiagnostics('a.ts').some((d) => d.source === 'typescript' && d.code === 2322),
    ).toBe(true);
  });
});

describe('a vector product used as a vector is clean in the editor (issue #43)', () => {
  const uniformStructFragment =
    '"use typeshade"\n' +
    'class Uniforms {\n' +
    '  tint: vec4\n' +
    '  gain: f32\n' +
    '}\n' +
    'declare const u: uniform<Uniforms>\n' +
    'interface VsOut {\n' +
    '  pos: builtin<"position">\n' +
    '  uv: location<0, vec2>\n' +
    '}\n' +
    '@fragment export function fs(vo: VsOut): vec4 {\n' +
    '  return vec4(u.tint.rgb * (vo.uv.y * u.gain), u.tint.a)\n' +
    '}\n';

  it('hello-uniform-struct.shade.ts (#18) without its annotated local has zero diagnostics', () => {
    const service = ambientService();
    service.openDocument('a.ts', uniformStructFragment);
    expect(
      service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
    ).toEqual([]);
  });
});

describe('AMBIENT_LIB_URI: the bundled shade.d.ts itself must type-check cleanly', () => {
  it('produces zero TypeScript diagnostics against its own compiler options', () => {
    const session = new LanguageSession({});
    session.openDocument('a.ts', '"use typeshade"\nexport function f(): void {}\n', undefined);
    const diagnostics = request(session, (view) => {
      const path = view.paths.programPathOf(AMBIENT_LIB_URI);
      return [
        ...view.program.getSyntacticDiagnostics(path),
        ...view.program.getSemanticDiagnostics(path),
      ];
    });
    expect(diagnostics.map((d) => flattenDiagnosticMessage(d, '\n'))).toEqual([]);
  });

  it('actually type-checks vector arguments (a vec2 does not satisfy a vec4 parameter)', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\n' +
      'function g(a: vec4): void {}\n' +
      'export function f(): void {\n' +
      '  g(vec2(1, 2))\n' +
      '}\n';
    service.openDocument('a.ts', source);
    const diagnostics = service.getDiagnostics('a.ts');
    expect(diagnostics.some((d) => d.source === 'typescript' && d.code === 2740)).toBe(true);
  });

  it('actually type-checks member access on a vector (no member named "nope")', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\n' + 'export function f(a: vec4): f32 {\n' + '  return a.nope\n' + '}\n';
    service.openDocument('a.ts', source);
    const diagnostics = service.getDiagnostics('a.ts');
    expect(diagnostics.some((d) => d.source === 'typescript' && d.code === 2339)).toBe(true);
  });
});

describe('scalar brands: an f32/u32/... annotation never false-positives on a plain number', () => {
  it('an f32 helper function with an f32 parameter and return has zero diagnostics', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\n' +
      'export function h(a: f32, b: f32): f32 {\n' +
      '  return a * b\n' +
      '}\n';
    service.openDocument('a.ts', source);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });

  it('a bare float literal returned from an f32-annotated function has zero diagnostics', () => {
    const service = ambientService();
    const source = '"use typeshade"\nexport function h(a: f32): f32 {\n  return a + 1.\n}\n';
    service.openDocument('a.ts', source);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });

  it('an f32-typed local initialized from a float literal has zero diagnostics', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\nexport function h(): f32 {\n  let t: f32 = 1.0\n  return t\n}\n';
    service.openDocument('a.ts', source);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });

  it('dot(...), typed number in the ambient lib, satisfies an f32 return with zero diagnostics', () => {
    const service = ambientService();
    const source =
      '"use typeshade"\nexport function h(a: vec4, b: vec4): f32 {\n  return dot(a, b)\n}\n';
    service.openDocument('a.ts', source);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });
});

describe('WGSL_BUILTIN_NAMES stays in sync with core/sot.ts#WgslBuiltinName', () => {
  it('matches the type alias exactly', () => {
    const text = readFileSync(SOT_FILE, 'utf8');
    const sf = parseSourceFile(SOT_FILE, text, ScriptKind.TS);
    let names: string[] | undefined;
    sf.forEachChild((node) => {
      if (isTypeAliasDeclaration(node) && node.name.text === 'WgslBuiltinName') {
        const type = node.type;
        if (isUnionTypeNode(type)) {
          names = type.types.map((member) => {
            if (isLiteralTypeNode(member) && isStringLiteral(member.literal)) {
              return member.literal.text;
            }
            throw new Error('WgslBuiltinName member is not a string literal');
          });
        }
      }
    });
    expect(names, 'WgslBuiltinName type alias not found in core/sot.ts').toBeDefined();
    expect([...WGSL_BUILTIN_NAMES].sort()).toEqual([...names!].sort());
  });
});

describe('ATTRIBUTE_NAMES matches what lower/function.ts and structs.ts actually parse', () => {
  it('every listed name is checked for by the two decorator readers', () => {
    const fn = readFileSync(FUNCTION_FILE, 'utf8');
    const structs = readStructs();
    const builtinCheck = readFileSync(BUILTIN_CHECK_FILE, 'utf8');
    const combined = fn + structs + builtinCheck;
    for (const name of ATTRIBUTE_NAMES) {
      expect(combined, `${name} should be a literal this pipeline checks for`).toContain(
        `'${name}'`,
      );
    }
  });

  it('does not list a name the compiler does not implement (align/size/ignore)', () => {
    const fn = readFileSync(FUNCTION_FILE, 'utf8');
    const structs = readStructs();
    for (const name of ['align', 'size', 'ignore']) {
      expect(ATTRIBUTE_NAMES, `${name} is not implemented by the compiler`).not.toContain(name);
    }
    expect(structs, '@interpolate is read by the struct collector now').toContain(
      'interpolateAttributeArg',
    );
    expect(fn + structs).not.toContain("'ignore'");
  });
});
