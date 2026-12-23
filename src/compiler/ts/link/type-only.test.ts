import { describe, expect, it } from 'bun:test';
import { checkDocuments } from '../../../language-service/check.js';
import {
  bothHalves,
  bothRefuse,
  bothTake,
  type BothHalvesOptions,
} from '../../../testing/both-halves.js';
import { compile } from '../compile.js';

const USE = '"use typeshade";\n';
const MAIN = '/p/main.shade.ts';

const LIB = `${USE}export const N: f32 = 2.;
export const SIZE: override<u32> = 2;
export const WHOLE = 2;
export function g(x: f32): f32 { return x; }
export class C { static S: f32 = 4.; a: f32 = 1.; }
export enum E { A, B }
export interface P { a: f32; }
export namespace T { export const G: f32 = 1.; }
export declare const u: uniform<f32>;
`;

const FILES: Readonly<Record<string, string>> = {
  '/p/lib.shade.ts': LIB,
  '/p/types.shade.ts': `${USE}export type { N } from "./lib.shade.ts";\n`,
  '/p/all-types.shade.ts': `${USE}export type * from "./lib.shade.ts";\n`,
  '/p/local.shade.ts': `${USE}import type { N } from "./lib.shade.ts";\nexport { N };\n`,
  '/p/both.shade.ts': `${USE}export type * from "./lib.shade.ts";\nexport * from "./lib.shade.ts";\n`,
};

const readDocument = (name: string): string | undefined => FILES[name];
const options: BothHalvesOptions = { fileName: MAIN, compile: { readDocument } };

const byImport = (name: string, write: string, from = './lib.shade.ts'): string =>
  `"${name}" is a type here, not a value: this file imports it with "type". Write import ${write} from "${from}".`;
const byExport = (name: string): string =>
  `"${name}" is a type here, not a value: a "type" import or export on its way to this file drops the value. Write that one without "type".`;

const spans = (source: string, sentences: string | readonly string[]): string[] => {
  const { result } = bothRefuse(source, 'TS8022', sentences, options);
  const checked = checkDocuments([{ path: MAIN, uri: MAIN, text: source }], { readDocument });
  expect(checked.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual(
    result.diagnostics.map((d) => `${d.code} ${d.message}`),
  );
  return result.diagnostics.map((d) => source.slice(d.start, d.start + d.length));
};

const fn = (body: string): string => `export function f(x: f32): f32 { ${body} }\n`;

const VALUE_READS: readonly (readonly [string, string, string])[] = [
  ['an expression', 'N', fn('return x * N;')],
  ['an argument', 'N', fn('return abs(N);')],
  ['a call', 'g', fn('return g(x);')],
  ['new', 'C', fn('const c = new C(); return c.a;')],
  ['a static field', 'C', fn('return C.S;')],
  ['extends', 'C', `class K extends C { b: f32 = 1.; }\n${fn('return new K().b;')}`],
  ['a member of an enum', 'E', fn('return f32(E.B);')],
  ['a member of a namespace', 'T', fn('return T.G;')],
  ['a shorthand field', 'N', `interface S { N: f32; }\n${fn('const s: S = { N }; return s.N;')}`],
  ['a default', 'N', `function h(y: f32 = N): f32 { return y; }\n${fn('return h();')}`],
  ['a module constant', 'N', `const K: f32 = N * 2.;\n${fn('return K;')}`],
  ['a binding', 'u', fn('return u;')],
  [
    'the workgroup size of an entry',
    'SIZE',
    '@compute([SIZE])\nexport function cs(i: builtin<"global_invocation_id">): void {}\n',
  ],
];

describe('a type-only import brings no value (Rules 3.9 and 12.7, #1213)', () => {
  it.each(VALUE_READS)('refuses %s', (_what, name, body) => {
    expect(
      spans(
        `${USE}import type { ${name} } from "./lib.shade.ts";\n${body}`,
        byImport(name, `{ ${name} }`),
      ),
    ).toEqual([name]);
    expect(
      spans(
        `${USE}import { type ${name} } from "./lib.shade.ts";\n${body}`,
        byImport(name, `{ ${name} }`),
      ),
    ).toEqual([name]);
  });

  it.each(VALUE_READS)('takes a value import read by %s', (_what, name, body) => {
    bothTake(`${USE}import { ${name} } from "./lib.shade.ts";\n${body}`, options);
  });

  it('refuses each read, and names the import that brings the value', () => {
    expect(
      spans(`${USE}import { type N as Q } from "./lib.shade.ts";\n${fn('return x * Q + Q;')}`, [
        byImport('Q', '{ N as Q }'),
        byImport('Q', '{ N as Q }'),
      ]),
    ).toEqual(['Q', 'Q']);
  });

  it('refuses a value read through a type-only module namespace', () => {
    expect(
      spans(
        `${USE}import type * as lib from "./lib.shade.ts";\n${fn('return x * lib.N;')}`,
        byImport('lib', '* as lib'),
      ),
    ).toEqual(['lib']);
    bothTake(`${USE}import * as lib from "./lib.shade.ts";\n${fn('return x * lib.N;')}`, options);
  });

  it.each(['types', 'all-types', 'local'])(
    'refuses a value that %s.shade.ts exports as a type',
    (file) => {
      expect(
        spans(
          `${USE}import { N } from "./${file}.shade.ts";\n${fn('return x * N;')}`,
          byExport('N'),
        ),
      ).toEqual(['N']);
    },
  );

  it('takes a name that one way exports as a value', () => {
    bothTake(`${USE}import { N } from "./both.shade.ts";\n${fn('return x * N;')}`, options);
  });

  it('takes a type-only import read as a type', () => {
    bothTake(
      `${USE}import type { P, C, E } from "./lib.shade.ts";
import type * as lib from "./lib.shade.ts";
class K implements P { a: f32 = 1.; }
function h(p: P, c: C, e: E, q: lib.P): f32 { return p.a + c.a + f32(e) + q.a; }
export function f(x: f32): f32 { const p: P = { a: x }; return p.a + new K().a; }
`,
      options,
    );
  });

  it('takes one in an ambient class and in the key of a type member', () => {
    bothTake(
      `${USE}import type { C, E } from "./lib.shade.ts";
declare class K extends C { b: f32; }
interface Keyed { [E.A]: f32; }
declare const k: uniform<K>;
export function f(x: f32): f32 { return x * (k.b + k.a); }
`,
      options,
    );
  });

  it('refuses an override read through a type-only module namespace in @compute', () => {
    const entry = '@compute([lib.SIZE])\nexport function cs(): void {}\n';
    expect(
      spans(
        `${USE}import type * as lib from "./lib.shade.ts";\n${entry}`,
        byImport('lib', '* as lib'),
      ),
    ).toEqual(['lib']);
    bothTake(`${USE}import * as lib from "./lib.shade.ts";\n${entry}`, options);
  });

  it('says nothing more about the name', () => {
    expect(
      spans(
        `${USE}import type { g } from "./lib.shade.ts";\n${fn('const h = g; return x;')}`,
        byImport('g', '{ g }'),
      ),
    ).toEqual(['g']);
  });

  it('keeps another mistake that starts at the name', () => {
    const source = `${USE}import type { N } from "./lib.shade.ts";\n${fn('return x * N.zzz;')}`;
    const { diagnostics } = compile(source, { fileName: MAIN, readDocument });
    expect(diagnostics.map((d) => source.slice(d.start, d.start + d.length))).toEqual([
      'N',
      'N.zzz',
    ]);
    expect(bothHalves(source, options).editor).toHaveLength(2);
  });

  it('takes a local or a parameter of the name', () => {
    bothTake(
      `${USE}import type { N } from "./lib.shade.ts";
export function f(N: f32): f32 { return N; }
`,
      options,
    );
  });

  it('leaves an attribute that takes no constant to the attribute', () => {
    const sentence =
      'compute takes an array of one to three whole numbers, "@compute([64, 1, 1])"; "[WHOLE]" is not a workgroup shape.';
    for (const keyword of ['import', 'import type']) {
      bothRefuse(
        `${USE}${keyword} { WHOLE } from "./lib.shade.ts";
@compute([WHOLE])
export function cs(i: builtin<"global_invocation_id">): void {}
`,
        'TS8037',
        sentence,
        options,
      );
    }
  });

  it('reads the first `export *` that has the name, as TypeScript does', () => {
    const through = (first: string, second: string): BothHalvesOptions => ({
      fileName: MAIN,
      compile: {
        readDocument: (name) =>
          name === '/p/mid.shade.ts'
            ? `${USE}export * from "${first}";\nexport * from "${second}";\n`
            : FILES[name],
      },
    });
    const read = `${USE}import { N } from "./mid.shade.ts";\n${fn('return x * N;')}`;
    bothRefuse(read, 'TS8022', byExport('N'), through('./types.shade.ts', './lib.shade.ts'));
    bothTake(read, through('./lib.shade.ts', './types.shade.ts'));
  });

  it('takes a value that two names lead through one barrel, or through two files', () => {
    const barrel: Readonly<Record<string, string>> = {
      '/p/base.shade.ts': `${USE}export const G: f32 = 2.;\n`,
      '/p/renames.shade.ts': `${USE}import { G as BASE } from "./index.shade.ts";\nexport { BASE };\n`,
      '/p/index.shade.ts': `${USE}export * from "./base.shade.ts";\nexport * from "./renames.shade.ts";\n`,
      '/p/a.shade.ts': `${USE}export { H as Q } from "./b.shade.ts";\nexport const G: f32 = 2.;\n`,
      '/p/b.shade.ts': `${USE}export { G as H } from "./a.shade.ts";\n`,
    };
    for (const read of ['{ BASE } from "./index.shade.ts"', '{ Q as BASE } from "./a.shade.ts"']) {
      const { result } = bothTake(`${USE}import ${read};\n${fn('return x * BASE;')}`, {
        fileName: MAIN,
        compile: { readDocument: (name) => barrel[name] },
      });
      expect(result.eval('f', [3])).toBe(6);
    }
  });

  it('reports the read of an imported file in that file, where the program reaches it', () => {
    const lib = `${USE}import type { N } from "./lib.shade.ts";
export function reads(): f32 { return N; }
export function other(): f32 { return 1.; }
`;
    const read = (name: string) =>
      compile(`${USE}import { ${name} } from "./reads.shade.ts";\n${fn(`return x * ${name}();`)}`, {
        fileName: MAIN,
        readDocument: (n) => (n === '/p/reads.shade.ts' ? lib : FILES[n]),
      }).diagnostics.map((d) => `${d.fileName} ${d.code} ${d.message}`);
    expect(read('reads')).toEqual([`/p/reads.shade.ts TS8022 ${byImport('N', '{ N }')}`]);
    expect(read('other')).toEqual([]);
    bothRefuse(lib, 'TS8022', byImport('N', '{ N }'), {
      fileName: '/p/reads.shade.ts',
      compile: { readDocument },
    });
  });
});
