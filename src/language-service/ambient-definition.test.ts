// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { AMBIENT_LIB_FILE_TEXT, SHADE_DTS } from './ambient.js';
import { createTypeshadeLanguageService } from './service.js';
import { TypeshadeHost } from './host.js';
import { docOfDeclaration } from '../testing/ambient-function-docs.js';

const LIB_URI = '/ext/lib.typeshade.d.ts';
const NOCHECK_LINE = '// @ts-nocheck';
const REFERENCE_LINE = '/// <reference no-default-lib="true"/>';
const SHIPPED = new URL('../../dist/shade.d.ts', import.meta.url);
const MAIN = '/p/main.shade.ts';
const LIBRARY_MODULE = '/p/entities.shade.ts';

const PROGRAM =
  '"use typeshade";\n' +
  'function shade(n: vec3, k: f32): vec3 {\n' +
  '  const a = normalize(n)\n' +
  '  const b = mix(n, n, 0.5)\n' +
  '  const s = Math.sin(k)\n' +
  '  const p = Math.PI\n' +
  '  const c = vec3(s, p, k)\n' +
  '  return a\n' +
  '}\n' +
  'function typed(v: vec2): f32 {\n' +
  '  return v.x\n' +
  '}\n' +
  '@fragment export function fs(p: builtin<"position">, c: location<0, vec4>): vec4 {\n' +
  '  return vec4(typed(p.xy), 0.0, 0.0, 1.0)\n' +
  '}\n' +
  '@compute export function cs(): void {}\n';

function open(files: Readonly<Record<string, string>>) {
  const service = createTypeshadeLanguageService({
    ambientLib: AMBIENT_LIB_FILE_TEXT,
    ambientLibUri: LIB_URI,
  });
  for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
  return service;
}

function definitionsAt(
  service: ReturnType<typeof open>,
  file: string,
  text: string,
  needle: string,
  skip = 0,
) {
  const offset = text.indexOf(needle);
  expect(offset, `"${needle}" is in ${file}`).toBeGreaterThanOrEqual(0);
  return service.getDefinition(file, service.positionAt(file, offset + skip));
}

function declarationText(
  service: ReturnType<typeof open>,
  location: { uri: string; range: { start: { line: number; character: number } } },
): string {
  const start = service.offsetAt(location.uri, location.range.start);
  const text = AMBIENT_LIB_FILE_TEXT;
  return text.slice(text.lastIndexOf('\n', start) + 1, text.indexOf('\n', start));
}

describe('F12 in a shipped editor lands in the ambient file, on one declaration', () => {
  const halves = bothTake(PROGRAM, { fileName: MAIN });
  const service = open({ [MAIN]: PROGRAM });

  it('the program is one that both halves take', () => {
    expect(halves.editor).toEqual([]);
  });

  it.each(['normalize(', 'mix(n', 'vec3(s', 'Math.sin', 'Math.PI'])(
    'a call or a value at %s gives one location in the ambient file',
    (needle) => {
      const defs = definitionsAt(service, MAIN, PROGRAM, needle);
      expect(defs, needle).toHaveLength(1);
      expect(defs[0]!.uri).toBe(LIB_URI);
    },
  );

  it('Math.sin lands on the member sin', () => {
    const defs = definitionsAt(service, MAIN, PROGRAM, 'sin(k');
    expect(defs).toHaveLength(1);
    expect(declarationText(service, defs[0]!)).toMatch(/\bsin\(/);
  });

  it('the location at a call is the declaration that getResolvedSignature gives', () => {
    const host = new TypeshadeHost({ ambientLib: AMBIENT_LIB_FILE_TEXT, ambientLibUri: LIB_URI });
    host.openDocument(MAIN, PROGRAM);
    const languageService = ts.createLanguageService(host, ts.createDocumentRegistry());
    const program = languageService.getProgram()!;
    const checker = program.getTypeChecker();
    const sourceFile = program.getSourceFile(MAIN)!;
    for (const name of ['normalize', 'mix', 'vec3']) {
      const call = (function find(node: ts.Node): ts.CallExpression | undefined {
        if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === name) return node;
        return ts.forEachChild(node, find);
      })(sourceFile)!;
      const declaration = checker.getResolvedSignature(call)!.declaration!;
      const resolvedAt = ts.getNameOfDeclaration(declaration)!.getStart();
      const defs = definitionsAt(service, MAIN, PROGRAM, `${name}(`);
      expect(defs, name).toHaveLength(1);
      expect(service.offsetAt(LIB_URI, defs[0]!.range.start), name).toBe(resolvedAt);
    }
  });

  it.each([
    ['the end of a type name', 'vec4>', 4],
    ['the end of a call name', 'normalize(', 9],
    ['the end of a member call name', 'sin(k', 3],
  ] as const)('with the caret at %s, one location in the ambient file', (_name, needle, skip) => {
    const defs = definitionsAt(service, MAIN, PROGRAM, needle, skip);
    expect(defs).toHaveLength(1);
    expect(defs[0]!.uri).toBe(LIB_URI);
  });

  it('a call-form decorator on a parameter gives its function only', () => {
    const text =
      '"use typeshade";\n@fragment export function fs(@location(0) uv: vec2): vec4 {\n  return vec4(uv, 0, 1)\n}\n';
    const withDecorator = open({ [MAIN]: text });
    const defs = definitionsAt(withDecorator, MAIN, text, '@location(0)', 3);
    expect(defs).toHaveLength(1);
    expect(declarationText(withDecorator, defs[0]!)).toMatch(/declare function location\(/);
  });

  it('a type written as vec2 or location<…> gives its type declaration only', () => {
    for (const [needle, name] of [
      ['vec2)', 'vec2'],
      ['location<0', 'location'],
    ] as const) {
      const defs = definitionsAt(service, MAIN, PROGRAM, needle);
      expect(defs, needle).toHaveLength(1);
      expect(defs[0]!.uri).toBe(LIB_URI);
      expect(declarationText(service, defs[0]!)).toMatch(
        new RegExp(`^(interface|type) ${name}\\b`),
      );
    }
  });

  it('vec3 written as a type is one interface', () => {
    const source = '"use typeshade";\nfunction f(v: vec3): vec3 {\n  return v\n}\n';
    const typed = open({ [MAIN]: source });
    const defs = definitionsAt(typed, MAIN, source, 'vec3)');
    expect(defs).toHaveLength(1);
    expect(declarationText(typed, defs[0]!)).toMatch(/^interface vec3\b/);
  });

  it('@fragment lands on its declaration and no offset of it throws', () => {
    const start = PROGRAM.indexOf('@fragment');
    for (let offset = start; offset <= start + '@fragment'.length; offset++) {
      const defs = service.getDefinition(MAIN, service.positionAt(MAIN, offset));
      expect(defs, `offset ${offset}`).toHaveLength(1);
      expect(declarationText(service, defs[0]!)).toBe(
        'declare function fragment(target: Function, context?: unknown): void',
      );
    }
  });

  it('a bare @compute lands on the form that takes the target', () => {
    const defs = definitionsAt(service, MAIN, PROGRAM, '@compute', 3);
    expect(defs).toHaveLength(1);
    expect(declarationText(service, defs[0]!)).toBe(
      'declare function compute(target: Function, context?: unknown): void',
    );
  });

  it('a bare @invariant on a parameter lands on its declaration', () => {
    const source =
      '"use typeshade";\nexport function fs(@invariant p: vec4): vec4 {\n  return p\n}\n';
    const own = open({ [MAIN]: source });
    const start = source.indexOf('@invariant');
    for (let offset = start; offset <= start + '@invariant'.length; offset++) {
      const defs = own.getDefinition(MAIN, own.positionAt(MAIN, offset));
      expect(defs, `offset ${offset}`).toHaveLength(1);
      expect(declarationText(own, defs[0]!)).toBe(
        'declare function invariant(target: unknown, context?: unknown): void',
      );
    }
  });

  it('"position" in builtin<"position"> lands on the type builtin', () => {
    const defs = definitionsAt(service, MAIN, PROGRAM, '"position"', 2);
    expect(defs).toHaveLength(1);
    expect(defs[0]!.uri).toBe(LIB_URI);
    expect(declarationText(service, defs[0]!)).toMatch(/^type builtin</);
  });

  it('Math lands on its one declaration', () => {
    const defs = definitionsAt(service, MAIN, PROGRAM, 'Math.PI', 1);
    expect(defs).toHaveLength(1);
    expect(defs[0]!.uri).toBe(LIB_URI);
  });
});

describe('a decorator resolves by scope, not by name', () => {
  it('a decorator imported from a library module lands in that module', () => {
    const libraryText = 'export function entity(target: Function, context?: unknown): void {}\n';
    const source =
      '"use typeshade";\nimport { entity } from "./entities.shade.ts";\n@entity export function e(): void {}\n';
    const service = open({ [LIBRARY_MODULE]: libraryText, [MAIN]: source });
    const defs = definitionsAt(service, MAIN, source, '@entity', 2);
    expect(defs).toHaveLength(1);
    expect(defs[0]!.uri).toBe(LIBRARY_MODULE);
  });

  it('a local function that shadows a decorator name lands on the local function', () => {
    const source =
      '"use typeshade";\nfunction fragment(target: Function): void {}\n@fragment export function f(): void {}\n';
    const service = open({ [MAIN]: source });
    const defs = definitionsAt(service, MAIN, source, '@fragment export', 2);
    expect(defs).toHaveLength(1);
    expect(defs[0]!.uri).toBe(MAIN);
    expect(service.offsetAt(MAIN, defs[0]!.range.start)).toBe(
      source.indexOf('function fragment') + 'function '.length,
    );
  });
});

describe('the file that F12 opens', () => {
  it('is the two lines, a comment for its reader and SHADE_DTS, which holds neither line', () => {
    const lines = AMBIENT_LIB_FILE_TEXT.split('\n');
    expect(lines.slice(0, 2)).toEqual([NOCHECK_LINE, REFERENCE_LINE]);
    const comment = lines.slice(2, lines.indexOf('/*'));
    expect(comment.length).toBeGreaterThan(0);
    expect(comment.every((line) => line.startsWith('// '))).toBe(true);
    expect(comment.join(' ')).toContain('tsconfig.json');
    expect(AMBIENT_LIB_FILE_TEXT.endsWith(`\n${SHADE_DTS}`)).toBe(true);
    expect(SHADE_DTS).not.toContain(REFERENCE_LINE);
    expect(SHADE_DTS).not.toContain(NOCHECK_LINE);
  });

  it.runIf(existsSync(SHIPPED))('dist/shade.d.ts holds neither line', () => {
    expect(readFileSync(SHIPPED, 'utf8')).not.toContain(REFERENCE_LINE);
    expect(readFileSync(SHIPPED, 'utf8')).not.toContain(NOCHECK_LINE);
  });

  it('shows no diagnostic to TypeScript that reads it alone with the default library', () => {
    const noReference = AMBIENT_LIB_FILE_TEXT.replace(`${REFERENCE_LINE}\n`, '');
    expect(diagnosticsWithDefaultLibrary(AMBIENT_LIB_FILE_TEXT)).toEqual([]);
    expect(diagnosticsWithDefaultLibrary(noReference)).toEqual([]);
    expect(diagnosticsWithDefaultLibrary(noReference.replace(`${NOCHECK_LINE}\n`, ''))).not.toEqual(
      [],
    );
  });

  it('shows no diagnostic to TypeScript with noLib and no type packages', () => {
    const fileName = '/ext/lib.typeshade.d.ts';
    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2020,
      noLib: true,
      types: [],
      noEmit: true,
    };
    const host = ts.createCompilerHost(options);
    const read = host.getSourceFile.bind(host);
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === fileName
        ? ts.createSourceFile(name, AMBIENT_LIB_FILE_TEXT, languageVersion, true)
        : read(name, languageVersion, ...rest);
    const fileExists = host.fileExists.bind(host);
    host.fileExists = (name) => name === fileName || fileExists(name);
    const program = ts.createProgram([fileName], options, host);
    const diagnostics = ts.getPreEmitDiagnostics(program);
    expect(diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual(
      [],
    );
  });
});

function diagnosticsWithDefaultLibrary(text: string): readonly string[] {
  const fileName = '/ext/lib.typeshade.d.ts';
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2020,
    types: [],
    noEmit: true,
  };
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, ...rest) =>
    name === fileName
      ? ts.createSourceFile(name, text, languageVersion, true)
      : read(name, languageVersion, ...rest);
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => name === fileName || fileExists(name);
  const program = ts.createProgram([fileName], options, host);
  return ts
    .getPreEmitDiagnostics(program, program.getSourceFile(fileName))
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

const LIBRARY = ts.createSourceFile(
  'lib.d.ts',
  AMBIENT_LIB_FILE_TEXT,
  ts.ScriptTarget.Latest,
  true,
);

function tagsAt(offset: number): { summary: string; tags: readonly string[] } {
  let found: ts.Node | undefined;
  const visit = (node: ts.Node): void => {
    if (node.getStart(LIBRARY) > offset || offset >= node.end) return;
    if ((node as { jsDoc?: unknown }).jsDoc !== undefined) found = node;
    ts.forEachChild(node, visit);
  };
  visit(LIBRARY);
  const doc = (found as { jsDoc?: ts.JSDoc[] } | undefined)?.jsDoc?.at(-1);
  expect(doc, `a TSDoc block at ${offset}`).toBeDefined();
  return {
    summary: ts.getTextOfJSDocComment(doc!.comment) ?? '',
    tags: (doc!.tags ?? []).map((tag) => tag.tagName.text),
  };
}

describe('the full TSDoc at F12', () => {
  const typed = '"use typeshade";\nfunction f(v: vec3): vec3 {\n  return v\n}\n';

  it.each([
    ['vec3 written as a type', typed, 'vec3)', 0, ['see', 'see']],
    [
      'location<0',
      PROGRAM,
      'location<0',
      0,
      ['typeParam', 'typeParam', 'typeParam', 'example', 'see', 'see'],
    ],
    ['Math.sin', PROGRAM, 'sin(k', 0, ['param', 'returns', 'remarks', 'see', 'see']],
    ['Math', PROGRAM, 'Math.sin', 0, ['see', 'see']],
  ] as const)('%s lands on a summary and its tags', (_name, text, needle, skip, tags) => {
    const service = open({ [MAIN]: text });
    const defs = definitionsAt(service, MAIN, text, needle, skip);
    expect(defs).toHaveLength(1);
    const found = tagsAt(service.offsetAt(LIB_URI, defs[0]!.range.start) + 1);
    expect(found.summary.length).toBeGreaterThan(10);
    expect(found.tags).toEqual(tags);
  });
});

describe('the full TSDoc of a function at F12', () => {
  const halves = bothTake(PROGRAM, { fileName: MAIN });
  const service = open({ [MAIN]: PROGRAM });
  const library = ts.createSourceFile(
    'lib.d.ts',
    AMBIENT_LIB_FILE_TEXT,
    ts.ScriptTarget.Latest,
    true,
  );

  it.each([
    ['normalize', 'normalize('],
    ['mix', 'mix(n'],
  ])('%s has one @param for each parameter and a @see', (name, needle) => {
    expect(halves.editor).toEqual([]);
    const defs = definitionsAt(service, MAIN, PROGRAM, needle);
    expect(defs).toHaveLength(1);
    const at = service.offsetAt(LIB_URI, defs[0]!.range.start);
    const declaration = (function find(node: ts.Node): ts.FunctionDeclaration | undefined {
      if (ts.isFunctionDeclaration(node) && node.name!.getStart(library) === at) return node;
      return ts.forEachChild(node, find);
    })(library)!;
    expect(declaration.name!.text).toBe(name);
    const doc = docOfDeclaration(declaration);
    expect(doc.summary).not.toBe('');
    expect(doc.params.map((p) => p.name)).toEqual(
      declaration.parameters.map((p) => p.name.getText()),
    );
    expect(doc.see.length).toBeGreaterThan(0);
  });
});
