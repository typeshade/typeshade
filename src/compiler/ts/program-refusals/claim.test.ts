import { describe, expect, it } from 'bun:test';
import { checkDocuments } from '../../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { claimOf } from './claim.js';

const USE = '"use typeshade";\n';
const LIB = '/p/lib.shade.ts';
const MAIN = '/p/main.shade.ts';

const libOf = (body: string): string => `${USE}export const K = 0xF0000000;
function take(y: f32): f32 { return y; }
function tree() { return 3000000000 | 0; }
export function idx(x: f32, vi: u32): f32 { ${body} }
`;
const CALL = 'export function f(x: f32, vi: u32): f32 { return idx(x, vi); }\n';
const MAIN_TEXT = `${USE}import { idx } from "./lib.shade.ts";\n${CALL}`;

const readings = (at: string, by: string, remedy = ''): string =>
  `"${at}" is 4026531840 on its u32 bits and -268435456 in TypeScript, so the "${by}" does not say which value it means.${remedy}`;
const byBits = (at: string, remedy = ` Write "f32(${at})" for the float value.`): string =>
  `"${at}" is an integer by its bit operator, and this position takes an f32.${remedy}`;

const REFUSED: readonly (readonly [string, string, string, string])[] = [
  [
    'a conversion of a tree',
    'return f32(K | 0);',
    'K | 0',
    readings('K | 0', 'f32()', ' Write "i32(K | 0)" for the i32 value.'),
  ],
  [
    'a const that holds a tree',
    'const k = 0xF0000000 | 0; return k > 0 ? 1. : 0.;',
    'k',
    readings('k', '>', ' Write "const k = u32(0xF0000000 | 0)" for the u32 value.'),
  ],
  [
    'a quotient of a tree',
    'return (K | 0) / 2;',
    '(K | 0) / 2',
    '"K" is a u32 where "K | 0" reads it, and no operand of "(K | 0) / 2" has a declared type, so the "/" does not say which division it is. Write f32(…) around "K | 0" to choose the division.',
  ],
  [
    'a tree that no edit fixes',
    'return tree() / 2;',
    'tree()',
    '"tree()" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "/" does not say which value it means.',
  ],
  ['a tree in a float product', 'return x * (1 | 2);', 'x * (1 | 2)', byBits('1 | 2')],
  ['a tree returned as a float', 'return 1 | 2;', 'return 1 | 2;', byBits('1 | 2')],
  ['a tree in a vector', 'return vec2(x, 1 | 2).x;', 'vec2(x, 1 | 2)', byBits('1 | 2')],
  ['a tree as an argument', 'return take(1 | 2);', 'take(1 | 2)', byBits('1 | 2')],
];

describe('a refused integer tree of an imported file stands in that file, with its own sentence (Rules 12.5 and 12.7, #1314)', () => {
  it.each(REFUSED)('%s', (_name, body, at, sentence) => {
    const lib = libOf(body);
    const files: Readonly<Record<string, string>> = { [LIB]: lib, [MAIN]: MAIN_TEXT };
    const readDocument = (name: string): string | undefined => files[name];
    const places = (source: string, entry: string): string[] =>
      compile(source, { fileName: entry, readDocument }).diagnostics.map(
        (d) =>
          `${d.fileName} ${files[d.fileName]!.slice(d.start, d.start + d.length)} ${d.code} ${d.message}`,
      );
    const want = [`${LIB} ${at} TS8003 ${sentence}`];

    bothRefuse(lib, 'TS8003', sentence, { fileName: LIB });
    bothRefuse(lib + CALL, 'TS8003', sentence);
    expect(places(lib, LIB)).toEqual(want);
    expect(places(MAIN_TEXT, MAIN)).toEqual(want);

    const service = createTypeshadeLanguageService({ readDocument });
    for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
    expect(service.getDiagnostics(MAIN)).toEqual([]);
    expect(service.getDiagnostics(LIB).map((d) => `${d.code} ${d.message}`)).toEqual([
      `TS8003 ${sentence}`,
    ]);
    const { diagnostics } = checkDocuments([{ path: MAIN, uri: MAIN, text: MAIN_TEXT }], {
      readDocument,
    });
    expect(diagnostics.map((d) => `${d.file} ${d.code} ${d.message}`)).toEqual([
      `${LIB} TS8003 ${sentence}`,
    ]);
  });

  it('the program with the named edit compiles', () => {
    for (const body of ['return f32(i32(K | 0));', 'return x * f32(1 | 2);']) {
      const lib = libOf(body);
      bothTake(lib, { fileName: LIB });
      bothTake(MAIN_TEXT, {
        fileName: MAIN,
        compile: { readDocument: (name) => (name === LIB ? lib : undefined) },
      });
    }
  });

  it.each([
    [
      'a generic function',
      'export function lum<T extends number>(x: T): f32 { return x * (1 | 2); }',
      'lum(x)',
    ],
    [
      'a function with a parameter of no type',
      'export function lum(x) { return x * (1 | 2); }',
      'lum(x)',
    ],
    [
      'a function that takes a function',
      'export function lum(g: (a: f32) => f32, x: f32): f32 { return g(x) * (1 | 2); }',
      'lum((a) => a, x)',
    ],
  ])('a refusal that the use of %s makes stands on the use', (_name, declared, call) => {
    const lib = `${USE}${declared}\n`;
    const main = `${USE}import { lum } from "./lib.shade.ts";
export function f(x: f32): f32 { return ${call}; }
`;
    const { result } = bothRefuse(main, 'TS8003', byBits('1 | 2', ''), {
      fileName: MAIN,
      compile: { readDocument: (name) => (name === LIB ? lib : undefined) },
    });
    expect(
      result.diagnostics.map((d) => [d.fileName, main.slice(d.start, d.start + d.length)]),
    ).toEqual([[MAIN, call]]);
  });
});

describe('the claim of a sentence', () => {
  it('ends before the remedy', () => {
    expect(claimOf(byBits('1 | 2'))).toBe(byBits('1 | 2', ''));
    expect(claimOf('Unknown function "g". Declare it in this file.')).toBe('Unknown function "g".');
  });

  it('keeps a sentence with no remedy, and a quoted text that holds the word', () => {
    expect(claimOf('Duplicate function "Write it".')).toBe('Duplicate function "Write it".');
  });
});
