import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../../../../language-service/service.js';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { compile } from '../../compile.js';

const USE = '"use typeshade";\n';
const LIB = '/p/lib.shade.ts';
const MAIN = '/p/main.shade.ts';
const SIGNATURE = 'export function lum(c: vec3): f32;\n';
const needsBody = (name: string, where = ''): string =>
  `Function "${name}" needs a body. If the host's shader text supplies it, write ` +
  `"declare function ${name}(…)"${where}.`;
const inNamespace = (name: string): string => needsBody(name, ' at the top of the file');
const refusedLines = (source: string, sentences: string | readonly string[]): number[] =>
  bothRefuse(source, 'TS8020', sentences).result.diagnostics.map((d) => d.line);

describe('a function with no body is one mistake, whatever its number of signatures (Rule 12.4, #1210)', () => {
  it.each([1, 2, 3])('%i signature(s), in one file: on the last signature', (count) => {
    expect(refusedLines(USE + SIGNATURE.repeat(count), needsBody('lum'))).toEqual([count + 1]);
  });

  it.each([1, 2, 3])('%i signature(s), in an imported file: once, in that file', (count) => {
    const lib = USE + SIGNATURE.repeat(count);
    const main = `${USE}import { lum } from "./lib.shade.ts";
export function f(x: vec3): f32 { return lum(x); }
`;
    const files: Readonly<Record<string, string>> = {
      [LIB]: lib,
      [MAIN]: main,
    };
    const readDocument = (name: string): string | undefined => files[name];
    const found = compile(main, { fileName: MAIN, readDocument }).diagnostics;
    expect(found.map((d) => [d.fileName, d.line, d.character, d.code, d.message])).toEqual([
      [LIB, count + 1, 1, 'TS8020', needsBody('lum')],
    ]);
    const service = createTypeshadeLanguageService({ readDocument });
    for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
    expect(service.getDiagnostics(MAIN)).toEqual([]);
    expect(
      service.getDiagnostics(LIB).map((d) => [d.range.start.line + 1, d.code, d.message]),
    ).toEqual([[count + 1, 'TS8020', needsBody('lum')]]);
  });

  it('signatures of different types, and signatures apart from each other', () => {
    const second = 'export function lum(c: vec2): f32;\n';
    expect(refusedLines(USE + SIGNATURE + second, needsBody('lum'))).toEqual([3]);
    expect(
      refusedLines(`${USE}${SIGNATURE}const K: f32 = 1.;\n${second}`, needsBody('lum')),
    ).toEqual([4]);
  });

  it('two functions are two mistakes', () => {
    const other = 'export function hue(c: vec3): f32;\n';
    expect(
      refusedLines(USE + SIGNATURE + SIGNATURE + other + other, [
        needsBody('lum'),
        needsBody('hue'),
      ]),
    ).toEqual([3, 5]);
  });

  it('a declare function is a host function, and a second one is its own mistake', () => {
    const declared = 'declare function lum(c: vec3): f32;\n';
    bothTake(USE + declared);
    const { result } = bothRefuse(USE + declared + declared, 'TS8023', 'Duplicate function "lum".');
    expect(result.diagnostics.map((d) => d.line)).toEqual([3]);
  });

  it("a namespace's function, and a function of the file named like its emitted name", () => {
    const inside = `namespace N { ${SIGNATURE}${SIGNATURE}}\n`;
    expect(refusedLines(USE + inside, inNamespace('lum'))).toEqual([3]);
    const implemented =
      'namespace N { export function lum(c: vec3): f32 { return c.x; } }\n' +
      'export function N_lum(c: vec3): f32;\n';
    expect(refusedLines(USE + implemented, needsBody('N_lum'))).toEqual([3]);
  });

  it('namespaces that share an emitted prefix hold two functions', () => {
    const k = 'export function k(x: f32): f32';
    const implemented = `namespace A_B { ${k}; }
namespace A { export namespace B { ${k} { return x; } } }
`;
    expect(refusedLines(USE + implemented, inNamespace('k'))).toEqual([2]);
    const neither = `namespace A_B { ${k}; }\nnamespace A { export namespace B { ${k}; } }\n`;
    expect(refusedLines(USE + neither, [inNamespace('k'), inNamespace('k')])).toEqual([2, 3]);
  });

  it('two blocks of one namespace hold two functions, as TypeScript reads them', () => {
    const k = 'export function k(x: f32): f32';
    const block = `namespace N { ${k}; }\n`;
    expect(refusedLines(USE + block + block, [inNamespace('k'), inNamespace('k')])).toEqual([2, 3]);
    const apart = `${block}namespace N { ${k} { return x; } }\n`;
    expect(refusedLines(USE + apart, inNamespace('k'))).toEqual([2]);
  });

  it('an imported namespace of two blocks shows both mistakes in its file', () => {
    const block = 'export namespace N { export function k(x: f32): f32; }\n';
    const main = `${USE}import { N } from "./lib.shade.ts";
export function f(x: f32): f32 { return N.k(x); }
`;
    const readDocument = (name: string) => (name === LIB ? USE + block + block : undefined);
    expect(
      compile(main, { fileName: MAIN, readDocument }).diagnostics.map((d) => [d.fileName, d.line]),
    ).toEqual([
      [LIB, 2],
      [LIB, 3],
    ]);
    const service = createTypeshadeLanguageService({ readDocument });
    service.openDocument(LIB, USE + block + block);
    service.openDocument(MAIN, main);
    expect(service.getDiagnostics(MAIN)).toEqual([]);
    expect(service.getDiagnostics(LIB).map((d) => d.code)).toEqual(['TS8020', 'TS8020']);
  });

  it('keeps the report of TypeScript about another function', () => {
    const { editor } = bothHalves(`${USE}export function hue(c: f32): f32;
${SIGNATURE}export function hue(c: f32): f32 { return c; }
`);
    expect(editor.map((line) => line.slice(0, line.indexOf(':')))).toEqual([
      'typescript 2391',
      'typeshade TS8020',
      'typescript 2389',
    ]);
  });

  it('keeps the report of TypeScript beside a refused "declare" of a function with a body', () => {
    const { editor } = bothHalves(`${USE}function k(x: f32): f32 { return x; }
declare function k(x: f32): f32;
function k(x: f32): f32;
`);
    const codes = editor.map((line) => line.slice(0, line.indexOf(':')));
    expect(codes).toContain('typeshade TS8023');
    expect(codes).toContain('typescript 2391');
  });

  it('keeps the report of TypeScript beside a function with no name', () => {
    for (const body of ['', 'export function k(x: f32): f32 { return x; }\n']) {
      const { editor } = bothHalves(`${USE}${body}export default function (x: f32): f32;\n`);
      const codes = editor.map((line) => line.slice(0, line.indexOf(':')));
      expect(codes).toContain('typeshade TS8020');
      expect(codes).toContain('typescript 2391');
    }
  });

  it('signatures with a body compile', () => {
    bothTake(`${USE}${SIGNATURE}${SIGNATURE}export function lum(c: vec3): f32 { return c.x; }\n`);
  });
});
