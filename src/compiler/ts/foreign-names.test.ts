// Verifies: Rule 12.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import {
  isClassDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { parseSourceFile } from './program/source-file.js';
import { compile } from './compile.js';
import { TS_CODES } from './codes.js';
import { FOREIGN_NAMES, foreignNameRemedy } from './foreign-names.js';
import { BUILTIN_STAGE_RULES } from './builtin-check.js';
import { SHADE_DTS } from '../../language-service/ambient.js';
import {
  ATTRIBUTE_DOCS,
  BUILTIN_DOCS,
  CONSTANT_DOCS,
  FUNCTION_DOCS,
  MATH_MEMBER_DOCS,
  TYPE_DOCS,
} from '../../language-service/docs.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

function errors(source: string): string[] {
  return compile(`"use typeshade";\n${source}`)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code ?? ''} ${d.message}`);
}

function errorsAt(source: string): string[] {
  const text = `"use typeshade";\n${source}`;
  return compile(text)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code ?? ''} ${d.message} @${text.slice(d.start, d.start + d.length)}`);
}

function editorAt(source: string): string[] {
  const text = `"use typeshade";\n${source}`;
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', text);
  return service
    .getDiagnostics('a.ts')
    .map(
      (d) =>
        `${d.source} ${String(d.code)} ${d.message} @${text.slice(d.span.start, d.span.start + d.span.length)}`,
    );
}

function expectSameInEditor(source: string): void {
  expect(editorAt(source), source).toEqual(errorsAt(source).map((line) => `typeshade ${line}`));
}

describe('a GLSL or HLSL name is refused with TypeShade spelling as the remedy (#218)', () => {
  const rows: Readonly<Record<string, readonly [string, string]>> = {
    lerp: [
      'export function f(a: vec3, b: vec3): vec3 {\n  return lerp(a, b, 0.5);\n}',
      `${TS_CODES.UNKNOWN_FN} Unknown function "lerp". HLSL's lerp is mix here.`,
    ],
    fmod: [
      'export function f(a: f32): f32 {\n  return fmod(a, 2.);\n}',
      `${TS_CODES.UNKNOWN_FN} Unknown function "fmod". HLSL's fmod is the % operator, which ` +
        'truncates like fmod; mod() floors.',
    ],
    mul: [
      'export function f(m: mat4, v: vec4): vec4 {\n  return mul(m, v);\n}',
      `${TS_CODES.UNKNOWN_FN} Unknown function "mul". HLSL's mul is the * operator: m * v is ` +
        'a matrix-vector product.',
    ],
    float3: [
      'export function f(a: float3): f32 {\n  return 1.;\n}',
      `${TS_CODES.UNKNOWN_TYPE} Unknown type "float3". HLSL's float3 is vec3 here.`,
    ],
    gl_FragCoord: [
      '@fragment export function f(): vec4 {\n  return vec4(gl_FragCoord.x);\n}',
      `${TS_CODES.UNKNOWN_NAME} Unknown identifier "gl_FragCoord". GLSL's gl_FragCoord is a ` +
        'parameter here: pos: builtin<"position">.',
    ],
    gl_Position: [
      '@vertex export function f(): vec4 {\n  gl_Position = vec4(0.);\n  return vec4(0.);\n}',
      `${TS_CODES.UNKNOWN_NAME} Cannot assign to unknown name "gl_Position". GLSL's ` +
        'gl_Position is a field of the entry\'s return here: pos: builtin<"position">.',
    ],
    numthreads: [
      '@numthreads([64])\nexport function f(): void {}',
      `${TS_CODES.ATTRIBUTE_NAME} Unknown attribute "@numthreads". HLSL's numthreads is ` +
        '@compute([x, y, z]) here.',
    ],
  };
  for (const [name, [source, sentence]] of Object.entries(rows)) {
    it(`${name}: one diagnostic, naming the TypeShade spelling`, () => {
      expect(errors(source)).toEqual([sentence]);
      expectSameInEditor(source);
    });
  }

  it('keeps the sentence a name the table does not have always had', () => {
    const helper = 'export function f(a: f32): f32 {\n  return myHelper(a);\n}';
    expect(errors(helper)).toEqual([
      `${TS_CODES.UNKNOWN_FN} Unknown function "myHelper". Declare it in this file, or import ` +
        'it from another shader module.',
    ]);
    expectSameInEditor(helper);
    const value = 'export function f(a: f32): f32 {\n  return colr;\n}';
    expect(errors(value)).toEqual([`${TS_CODES.UNKNOWN_NAME} Unknown identifier "colr".`]);
    expectSameInEditor(value);
  });

  it('lets a function the file declares under a foreign name win (Rule 9.5)', () => {
    const source =
      'function lerp(a: f32, b: f32, t: f32): f32 {\n  return a + (b - a) * t;\n}\n' +
      'export function f(a: f32): f32 {\n  return lerp(a, 1., 0.5);\n}';
    expect(errors(source)).toEqual([]);
    expect(editorAt(source)).toEqual([]);
  });
});

describe('an address space is refused where it is written, and names the wrapper (#218)', () => {
  const SPACES = [
    ['groupshared', 'HLSL'],
    ['shared', 'GLSL'],
  ] as const;
  const KERNEL =
    '@compute([64]) export function k(li: builtin<"local_invocation_index">): void {\n';
  const positions: Readonly<Record<string, (type: string) => string>> = {
    'a module let': (type) =>
      `let tile: ${type};\n${KERNEL}  tile[li] = 1.;\n  workgroupBarrier();\n}`,
    "an entry's body": (type) => `${KERNEL}  let tile: ${type};\n  workgroupBarrier();\n}`,
    'a parameter': (type) => `export function f(a: ${type}): f32 {\n  return 1.;\n}`,
    'a return type': (type) => `export function f(): ${type} {\n  return 1.;\n}`,
    'a field of a class': (type) =>
      `class C {\n  a: ${type};\n}\nexport function f(): f32 {\n  return 1.;\n}`,
    'an argument of array': (type) =>
      `let tile: workgroup<array<${type}, 4>>;\n@compute([4]) export function k(): void {\n  workgroupBarrier();\n}`,
  };
  for (const [space, from] of SPACES) {
    for (const [where, program] of Object.entries(positions)) {
      it(`${space} as ${where}: one sentence in both halves, on the name`, () => {
        const source = program(`${space}<array<f32, 64>>`);
        const sentence =
          `${TS_CODES.UNKNOWN_TYPE} Unknown type "${space}". ${from}'s ${space} is the ` +
          'workgroup address space here: let x: workgroup<T>.';
        expect(errorsAt(source)).toEqual([`${sentence} @${space}`]);
        expect(editorAt(source)).toEqual([`typeshade ${sentence} @${space}`]);
      });
    }
  }

  it('names a wrapper that compiles, in both halves', () => {
    const source = positions['a module let']!('workgroup<array<f32, 64>>');
    expect(errors(source)).toEqual([]);
    expect(editorAt(source)).toEqual([]);
    expect(compile(`"use typeshade";\n${source}`).wgsl).toContain('var<workgroup> tile');
  });

  it('is the same sentence for the type argument written any way', () => {
    for (const type of ['groupshared<f32>', 'groupshared<f32[]>', 'groupshared<Foo>']) {
      expect(
        errorsAt(positions['a parameter']!(type)).filter((line) =>
          line.includes('Unknown type "groupshared"'),
        ),
        type,
      ).toEqual([
        `${TS_CODES.UNKNOWN_TYPE} Unknown type "groupshared". HLSL's groupshared is the ` +
          'workgroup address space here: let x: workgroup<T>. @groupshared',
      ]);
    }
  });
});

function ambientNames(): ReadonlySet<string> {
  const names = new Set<string>();
  const file = parseSourceFile('shade.d.ts', SHADE_DTS);
  for (const statement of file.statements) {
    if (isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (isIdentifier(d.name)) names.add(d.name.text);
      }
    } else if (
      (isFunctionDeclaration(statement) ||
        isTypeAliasDeclaration(statement) ||
        isInterfaceDeclaration(statement) ||
        isClassDeclaration(statement)) &&
      statement.name !== undefined
    ) {
      names.add(statement.name.text);
    }
  }
  return names;
}

describe('FOREIGN_NAMES translates only to names TypeShade has, and only names it does not', () => {
  const declared = ambientNames();
  const TABLES = [
    TYPE_DOCS,
    ATTRIBUTE_DOCS,
    BUILTIN_DOCS,
    FUNCTION_DOCS,
    CONSTANT_DOCS,
    MATH_MEMBER_DOCS,
  ];
  const TABLE_OF_KIND: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    function: FUNCTION_DOCS,
    type: TYPE_DOCS,
    'address space': TYPE_DOCS,
    attribute: ATTRIBUTE_DOCS,
    builtin: BUILTIN_DOCS,
  };

  it('holds the 112 rows it started with', () => {
    expect(Object.keys(FOREIGN_NAMES)).toHaveLength(112);
  });

  it('names no source TypeShade declares, so none can shadow a real name', () => {
    expect(Object.keys(FOREIGN_NAMES).filter((name) => declared.has(name))).toEqual([]);
    expect(
      Object.keys(FOREIGN_NAMES).filter((name) => TABLES.some((t) => Object.hasOwn(t, name))),
    ).toEqual([]);
  });

  it('names a target of its own kind that TypeShade has, so a remedy never fails in turn', () => {
    const wrong = Object.entries(FOREIGN_NAMES)
      .filter(([, row]) => row.name !== undefined)
      .filter(([, row]) => !Object.hasOwn(TABLE_OF_KIND[row.kind] ?? {}, row.name!))
      .map(([name, row]) => `${name} -> ${row.name!} (${row.kind})`);
    expect(wrong).toEqual([]);
    for (const [name, row] of Object.entries(FOREIGN_NAMES)) {
      if (row.name === undefined) {
        expect(row.note, name).toBeDefined();
        expect(['operator', 'statement'], name).toContain(row.kind);
      }
    }
  });

  it('gives each built-in value a direction its WGSL id has', () => {
    for (const [name, row] of Object.entries(FOREIGN_NAMES)) {
      if (row.kind !== 'builtin') continue;
      const directions = new Set((BUILTIN_STAGE_RULES[row.name!] ?? []).map((r) => r.direction));
      if (row.io === 'either') {
        expect([...directions].sort(), name).toEqual(['input', 'output']);
      } else {
        expect(directions.has(row.io!), `${name} is an ${String(row.io)} of ${row.name!}`).toBe(
          true,
        );
      }
    }
  });

  it('phrases every row as one sentence', () => {
    for (const name of Object.keys(FOREIGN_NAMES)) {
      const remedy = foreignNameRemedy(name)!;
      expect(remedy, name).toMatch(/^(GLSL|HLSL)'s /);
      expect(remedy.endsWith('.'), name).toBe(true);
      expect(remedy, name).not.toContain('`');
    }
  });
});

describe('the editor shows the compiler sentence for a foreign name, and keeps a typo fix', () => {
  const shown = (source: string): string[] => {
    const service = createTypeshadeLanguageService();
    service.openDocument('a.ts', `"use typeshade";\n${source}`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${String(d.code)} ${d.message}`);
  };

  it("drops TypeScript's nearest-spelling guess for fmod, which would be mod", () => {
    expect(shown('export function f(a: f32): f32 {\n  return fmod(a, 2.);\n}')).toEqual([
      'typeshade TS8004 Unknown function "fmod". HLSL\'s fmod is the % operator, which ' +
        'truncates like fmod; mod() floors.',
    ]);
  });

  it('names the spelling fix for a name that is only misspelled, in the same sentence', () => {
    expect(shown('export function f(x: f32): f32 {\n  return clmap(x, 0., 1.);\n}')).toEqual([
      'typeshade TS8004 Unknown function "clmap". Did you mean "clamp"?',
    ]);
  });
});
