import { describe, expect, it } from 'bun:test';
import { checkDocuments } from '../../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';

const LIB = '/p/lib.shade.ts';
const MAIN = '/p/main.shade.ts';
const USE = '"use typeshade";\n';
const IMPORTER = `${USE}import { lum } from "./lib.shade.ts";
export function f(x: f32): f32 { return lum(x); }
`;

const ASYNC =
  '"lum" is async, and a shader function runs to completion in one call: there is no event loop to wait on. Remove "async" and each "await".';
const BODY =
  'Function "lum" needs a body. If the host\'s shader text supplies it, write "declare function lum(…)".';
const DUPLICATE = 'Duplicate function "lum".';

const ONE = 'export function lum(c: f32): f32 { return c; }\n';

const PROGRAMS: readonly (readonly [string, string, string, string, string])[] = [
  [
    'an async function',
    'export async function lum(c: f32): f32 { return c; }\n',
    'TS8013',
    ASYNC,
    '2:1-2:53',
  ],
  [
    '`export` on its own line',
    'export\nasync function lum(c: f32): f32 { return c; }\n',
    'TS8013',
    ASYNC,
    '2:1-3:46',
  ],
  [
    'a comment after `export`',
    'export /* c */ async function lum(c: f32): f32 { return c; }\n',
    'TS8013',
    ASYNC,
    '2:1-2:61',
  ],
  ['a function with no body', 'export function lum(c: f32): f32;\n', 'TS8020', BODY, '2:1-2:34'],
  ['a second declaration', ONE + ONE, 'TS8023', DUPLICATE, '3:1-3:47'],
  [
    'a second declaration after an `export default`',
    `export default function lum(c: f32): f32 { return c; }\n${ONE}`,
    'TS8023',
    DUPLICATE,
    '3:1-3:47',
  ],
  [
    'a declaration with no `export` beside it',
    `async function g(c: f32): f32 { return c; }\n${ONE.replace('return c', 'return g(c)')}`,
    'TS8013',
    ASYNC.replace('lum', 'g'),
    '2:1-2:44',
  ],
];

describe('one place for a mistake of an imported declaration, in every reader (Rule 12.7, #1227)', () => {
  it.each(PROGRAMS)('%s', (_name, body, code, sentence, place) => {
    const files: Readonly<Record<string, string>> = { [LIB]: USE + body, [MAIN]: IMPORTER };
    const readDocument = (name: string): string | undefined => files[name];

    const compiled = (entry: string): string[] =>
      compile(files[entry]!, { fileName: entry, readDocument })
        .diagnostics.filter((d) => d.code === code)
        .map(
          (d) =>
            `${d.fileName} ${d.line}:${d.character}-${d.endLine}:${d.endCharacter} ${d.message}`,
        );
    const want = [`${LIB} ${place} ${sentence}`];
    expect(compiled(MAIN)).toEqual(want);
    expect(compiled(LIB)).toEqual(want);

    const service = createTypeshadeLanguageService({ readDocument });
    for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
    const edited = (uri: string): string[] =>
      service
        .getDiagnostics(uri)
        .filter((d) => d.code === code)
        .map(
          ({ range: { start, end }, message }) =>
            `${uri} ${start.line + 1}:${start.character + 1}-${end.line + 1}:${end.character + 1} ${message}`,
        );
    expect(edited(LIB)).toEqual(want);
    expect(edited(MAIN)).toEqual([]);

    const checked = checkDocuments([{ path: MAIN, uri: MAIN, text: IMPORTER }], { readDocument })
      .diagnostics.filter((d) => d.code === code)
      .map((d) => `${d.file} ${d.line}:${d.column}-${d.endLine}:${d.endColumn} ${d.message}`);
    expect(checked).toEqual(want);
  });

  it('a mistake inside the declaration keeps its own place', () => {
    const lib = `${USE}export function lum(c: f32): f32 { return nope(c); }\n`;
    const found = compile(IMPORTER, {
      fileName: MAIN,
      readDocument: (name) => (name === LIB ? lib : undefined),
    }).diagnostics;
    expect(found.map((d) => lib.slice(d.start, d.start + d.length))).toEqual(['nope']);
  });

  it('a declaration of the file itself that the linker renames keeps its `export`', () => {
    const lib = `${USE}export function h(x: f32): f32 { return mix(x, 1., 0.5); }\n`;
    const main = `${USE}import { h } from "./lib.shade.ts";
export async function mix(x: f32): f32 { return h(x); }
`;
    const { result } = bothRefuse(main, 'TS8013', ASYNC.replace('lum', 'mix'), {
      fileName: MAIN,
      compile: { readDocument: (name) => (name === LIB ? lib : undefined) },
    });
    expect(result.diagnostics.map((d) => `${d.line}:${d.character}`)).toEqual(['3:1']);
  });

  it('the valid program compiles', () => {
    bothTake(IMPORTER, {
      fileName: MAIN,
      compile: { readDocument: (name) => (name === LIB ? USE + ONE : undefined) },
    });
  });
});
