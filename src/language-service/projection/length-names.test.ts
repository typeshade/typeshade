// Verifies: Rule 6.5, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../service.js';

type Files = Readonly<Record<string, string>>;
const MAIN = '/w/main.shade.ts';
const LIB = '/w/lib.shade.ts';
const PLAIN = '/w/plain.ts';
const D = '"use typeshade";\n';
const uses = (length: string): string =>
  `function first(xs: array<f32, ${length}>): f32 { return xs[0]; }
export function f(): f32 { return first(new Array(${length}).fill(1.)); }
`;

const PROGRAMS: Readonly<Record<string, readonly [files: Files, places: number]>> = {
  'a computed constant': [
    { [MAIN]: `${D}const A = 4;\nconst SIZE = A * 3 + 1;\n${uses('SIZE')}` },
    3,
  ],
  'a member of a namespace': [
    { [MAIN]: `${D}namespace L { export const SIZE: u32 = 13; }\n${uses('L.SIZE')}` },
    3,
  ],
  'an override': [
    {
      [MAIN]: `${D}const SIZE: override<u32> = 4;\nlet w: workgroup<array<f32, SIZE>>;\n@compute([1]) export function f(): void { w[0] = 1.; }\n`,
    },
    2,
  ],
  'an alias that nothing reads': [
    {
      [MAIN]: `${D}const SIZE = 3;\ntype Row = array<f32, SIZE>;\nexport function f(): f32 { return 1.; }\n`,
    },
    2,
  ],
  'an imported constant': [
    {
      [MAIN]: `${D}import { SIZE } from "./lib.shade";\n${uses('SIZE')}`,
      [LIB]: `${D}export const SIZE = 6 * 2;\n`,
    },
    4,
  ],
  'a member of an imported namespace': [
    {
      [MAIN]: `${D}import { L } from "./lib.shade";\n${uses('L.SIZE')}`,
      [LIB]: `${D}export namespace L { export const SIZE = 7; }\n`,
    },
    3,
  ],
  'a name of a module namespace': [
    {
      [MAIN]: `${D}import * as lib from "./lib.shade";\n${uses('lib.SIZE')}`,
      [LIB]: `${D}export const SIZE = 7;\n`,
    },
    3,
  ],
  'a constant of a plain file': [
    {
      [MAIN]: `${D}import { SIZE } from "./plain";\n${uses('SIZE')}`,
      [PLAIN]: 'export const SIZE = 4 * 2;\n',
    },
    4,
  ],
  'a field of an object of a plain file': [
    {
      [MAIN]: `${D}import { L } from "./plain";\n${uses('L.SIZE')}`,
      [PLAIN]: 'export const L = { SIZE: 6 } as const;\n',
    },
    3,
  ],
};

const readerOf = (files: Files) => (uri: string) => files[uri];
const refusalsOf = (files: Files): string[] =>
  compile(files[MAIN]!, { fileName: MAIN, readDocument: readerOf(files) }).diagnostics.map(
    (d) => d.message,
  );

function serviceOver(files: Files, opened = Object.keys(files)) {
  const service = createTypeshadeLanguageService({ readDocument: readerOf(files) });
  for (const uri of opened) if (uri !== PLAIN) service.openDocument(uri, files[uri]!);
  return service;
}

function renamed(files: Files, edits: ReturnType<ReturnType<typeof serviceOver>['rename']>): Files {
  const after: Record<string, string> = { ...files };
  for (const [uri, list] of Object.entries(edits)) {
    const lines = files[uri]!.split('\n');
    const offsetOf = (at: { line: number; character: number }): number =>
      lines.slice(0, at.line).join('\n').length + (at.line > 0 ? 1 : 0) + at.character;
    for (const edit of [...list].sort((a, b) => offsetOf(b.range.start) - offsetOf(a.range.start)))
      after[uri] =
        after[uri]!.slice(0, offsetOf(edit.range.start)) +
        edit.newText +
        after[uri]!.slice(offsetOf(edit.range.end));
  }
  return after;
}

describe('the name of a length is a use of its declaration', () => {
  it.each(Object.entries(PROGRAMS))('%s', (_name, [files, places]) => {
    const text = files[MAIN]!;
    expect(refusalsOf(files)).toEqual([]);
    expect(serviceOver(files, [MAIN]).getDiagnostics(MAIN)).toEqual([]);
    const service = serviceOver(files);
    expect(service.getDiagnostics(MAIN)).toEqual([]);
    const position = service.positionAt(MAIN, text.indexOf('SIZE', text.indexOf('array<')));
    expect(service.getHover(MAIN, position)!.contents).toContain('SIZE');
    expect(service.getHover(MAIN, position)!.contents).not.toContain('any');
    const [definition] = service.getDefinition(MAIN, position);
    const { start } = definition!.range;
    const line = files[definition!.uri]!.split('\n')[start.line]!;
    expect(line.slice(start.character)).toMatch(/^SIZE\b/);
    expect(service.getReferences(MAIN, position, { includeDeclaration: true })).toHaveLength(
      places,
    );
    const after = renamed(files, service.rename(MAIN, position, 'COUNT'));
    expect(Object.values(after).join('')).not.toContain('SIZE');
    expect(refusalsOf(after)).toEqual([]);
    expect(serviceOver(after).getDiagnostics(MAIN)).toEqual([]);
  });

  it.each([
    ['a constant', 'const N = 2;'],
    ['an override', 'const N: override<u32> = 2;'],
  ])('shows the written type of %s in a hover and in signature help', (_name, declared) => {
    const source = `${D}${declared}\ntype Row = array<f32, N>;\nfunction g(a: array<f32, N>, b: f32): f32 { return a[0]; }\nexport function f(r: Row): f32 { return g(r, 1.); }\n`;
    const service = serviceOver({ [MAIN]: source });
    const at = (needle: string) => service.positionAt(MAIN, source.indexOf(needle));
    expect(service.getHover(MAIN, at('Row ='))!.contents).toContain('type Row = array<f32, N>');
    const help = service.getSignatureHelp(MAIN, at('r, 1.'))!.signatures[0]!;
    expect(help.label).toContain('a: array<f32, N>');
    expect(help.parameters[0]!.label).toBe('a: array<f32, N>');
  });

  it('does not take the constant of a body for the name in the return type', () => {
    const source = `${D}const N = 2;\nfunction g(): array<f32, N> { const N = 7.; return [N, 1.]; }\nexport function f(): f32 { return g()[0]; }\n`;
    const service = serviceOver({ [MAIN]: source });
    expect(service.getDiagnostics(MAIN)).toEqual([]);
    const body = service.positionAt(MAIN, source.indexOf('N = 7.'));
    const renamed = service.rename(MAIN, body, 'M');
    expect(JSON.stringify(renamed).match(/newText/g)).toHaveLength(2);
  });

  it('leaves the name of a type and of a type parameter as it is written', () => {
    const source = `${D}type Four = 4;\n${uses('4').replace('array<f32, 4>', 'array<f32, Four>')}`;
    const service = serviceOver({ [MAIN]: source });
    expect(service.getDiagnostics(MAIN)).toEqual([]);
    const at = service.positionAt(MAIN, source.indexOf('Four>'));
    expect(service.getHover(MAIN, at)!.contents).toContain('type Four = 4');
  });
});
