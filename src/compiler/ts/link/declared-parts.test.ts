import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';

const USE = '"use typeshade";\n';
const LIB = '/p/lib.shade.ts';
const MAIN = '/p/main.shade.ts';
const TWO_BLOCKS = `${USE}export namespace N { export function a(x: f32): f32 { return x; } }
export namespace N {
  export function b(x: f32): f32 { return x * 2.; }
  export const K: f32 = 3.;
}
`;
const reads = (lib: string) => (name: string) => (name === LIB ? lib : undefined);

describe('an imported namespace is linked with each of its blocks (Rule 3.9)', () => {
  it.each([
    ['a named import', 'import { N } from "./lib.shade.ts";', 'N.a(x) + N.b(x) * 10. + N.K'],
    [
      'a module namespace',
      'import * as lib from "./lib.shade.ts";',
      'lib.N.a(x) + lib.N.b(x) * 10. + lib.N.K',
    ],
    [
      'an alias beside a namespace of its name',
      'import { N as Q } from "./lib.shade.ts";\nnamespace N { export function b(x: f32): f32 { return x * 700.; } }',
      'Q.a(x) + Q.b(x) * 10. + Q.K + N.b(0.)',
    ],
  ])('%s', (_name, head, sum) => {
    const { result } = bothTake(
      `${USE}${head}\nexport function f(x: f32): f32 { return ${sum}; }\n`,
      {
        fileName: MAIN,
        compile: { readDocument: reads(TWO_BLOCKS) },
      },
    );
    expect(result.eval('f', [5])).toBe(108);
  });

  it('a function with no body in two blocks is refused in its file, once in each reader', () => {
    const block = 'export namespace N { export function k(x: f32): f32; }\n';
    const lib = USE + block + block;
    const main = `${USE}import { N } from "./lib.shade.ts";
export function f(x: f32): f32 { return N.k(x); }
`;
    const want = ['/p/lib.shade.ts 3 TS8020'];
    expect(
      compile(main, { fileName: MAIN, readDocument: reads(lib) }).diagnostics.map(
        (d) => `${d.fileName} ${d.line} ${d.code}`,
      ),
    ).toEqual(want);
    const service = createTypeshadeLanguageService();
    service.openDocument(LIB, lib);
    service.openDocument(MAIN, main);
    expect(
      [LIB, MAIN].flatMap((uri) =>
        service.getDiagnostics(uri).map((d) => `${d.uri} ${d.range.start.line + 1} ${d.code}`),
      ),
    ).toEqual(want);
  });
});
