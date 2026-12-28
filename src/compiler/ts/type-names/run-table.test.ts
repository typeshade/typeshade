// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { hostFace } from '../host-face.js';
import { inTypeNameRun, runTable } from './run-table.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const program = (declarations: string, body: string): string =>
  `"use typeshade";\n${declarations}\nexport function t(k: f32): f32 { ${body} }`;

const structs = (source: string): string[] =>
  [...bothTake(source).result.wgsl!.matchAll(/^struct (\w+)/gm)].map((m) => m[1]!);

const UNIONS = `interface A { kind: 'p'; a: f32 }
interface B_C { kind: 'q'; b: i32 }
interface A_B { kind: 'r'; c: u32 }
interface C { kind: 's'; d: f32 }
function f(x: A | B_C): f32 { return x.kind === 'p' ? x.a : f32(x.b); }
function g(x: A_B | C): f32 { return x.kind === 'r' ? f32(x.c) : x.d; }
`;
const FIRST = "const p: A | B_C = k > 2. ? { kind: 'p', a: 1. } : { kind: 'q', b: 2 };";
const SECOND = "const q: A_B | C = k > 2. ? { kind: 'r', c: 4 } : { kind: 's', d: 7. };";

const OPTIONALS = `class array_f32_2 { a: i32 = 7; }
function f(x: array<f32, 2> | undefined): f32 { return x === undefined ? 1. : x[1]; }
function g(x: array_f32_2 | undefined): f32 { return x === undefined ? 2. : f32(x.a); }
`;

const RECORDS = `function f(): Record<'a' | 'b', f32> | undefined { return { a: 3., b: 4. }; }
function g(): Record<'b' | 'c', f32> | undefined { return { b: 5., c: 6. }; }
`;

describe('two types whose readable names are one', () => {
  it.each([
    ['unions', program(UNIONS, `${FIRST} ${SECOND} return f(p) * 10. + g(q);`), 14],
    [
      'unions, the other first',
      program(UNIONS, `${SECOND} ${FIRST} return f(p) * 10. + g(q);`),
      14,
    ],
    [
      'unions that function types take',
      program(
        `${UNIONS}interface S { h: (x: A | B_C) => f32; j: (x: A_B | C) => f32 }`,
        "const s: S = { h: f, j: g }; return s.h({ kind: 'p', a: 1. }) * 10. + s.j({ kind: 's', d: 6. });",
      ),
      16,
    ],
    [
      'optionals of an array and of a class',
      program(OPTIONALS, 'return f([3., 4.]) * 10. + g(new array_f32_2());'),
      47,
    ],
    [
      'optionals of two records',
      program(
        RECORDS,
        'const x = f(); const y = g(); return (x === undefined ? 0. : x.b) * 10. + (y === undefined ? 0. : y.b);',
      ),
      45,
    ],
  ])('keep their values: %s', (_, source, want) => {
    takesAsTypeScript(source, 't', [3], want);
    const names = structs(source);
    expect(new Set(names).size).toBe(names.length);
  });

  it('have the readable name where only one of them is in the program, after another compile', () => {
    const one = program(UNIONS, `${SECOND} return g(q);`)
      .replace(/^interface (A|B_C) .*\n/gm, '')
      .replace(/^function f\(.*\n/m, '');
    const alone = structs(one);
    structs(program(UNIONS, `${FIRST} ${SECOND} return f(p) * 10. + g(q);`));
    expect(structs(one)).toEqual(alone);
    expect(alone.some((name) => /union.*A_B_C_*$/.test(name))).toBe(true);
  });

  it('are not taken for one another', () => {
    const source = program(
      RECORDS,
      "const y: Record<'b' | 'c', f32> | undefined = f(); return y === undefined ? 0. : y.b;",
    );
    bothRefuse(
      source,
      'TS8003',
      'Type mismatch: Record<"a" | "b", f32> | undefined to Record<"b" | "c", f32> | undefined.',
    );
  });
});

describe('two collections whose keys are sets of strings', () => {
  const kernel = (first: string, second: string): string => `"use typeshade";
export function run(m: Set<'a' | 'b'>, n: Set<'a' | 'c'>, out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = (m.has('${first}') ? 1. : 2.) + (n.has('${second}') ? 10. : 20.);
  }
}`;

  it('read each member in its own set, in one program and after another one', () => {
    const written = (source: string): string => {
      bothTake(source);
      const face = hostFace(source, { fileName: '/app/m.shade.ts', runtime: '/app/runtime.ts' });
      return face.code!;
    };
    const idsApart = written(kernel('b', 'c'));
    const first = written(kernel('a', 'a'));
    expect(first).not.toBe(idsApart);
    expect(written(kernel('b', 'c'))).toBe(idsApart);
    for (const [one, other, members] of [
      ['c', 'c', '"a" | "b"'],
      ['b', 'b', '"a" | "c"'],
    ] as const) {
      bothRefuse(
        kernel(one, other),
        'TS8003',
        `"${one}" is not a member of ${members}, so it has no id there. Write one of the members.`,
      );
    }
  });

  it('are no parameter of a function type', () => {
    bothRefuse(
      kernel('b', 'c').replace(
        '  for',
        "  const f: (q: Map<'a' | 'b', f32>) => f32 = (q) => 1.;\n  for",
      ),
      'TS8002',
      "A Map<K, V> is a kernel function's parameter only: an exported function that takes an array " +
        'with no size (Rule 8.22). Take it as a parameter of that function.',
    );
  });
});

describe('a name that two compiles give to two types', () => {
  it('is the first only for the type of the first compile', () => {
    const table = runTable<{ readonly key: string }>(true);
    const add = (key: string): string =>
      inTypeNameRun(() => table.add('__opt_sample', key, () => ({ key })));
    expect([add('one'), add('two')]).toEqual(['__opt_sample', '__opt_sample']);
    expect(table.isFirst('__opt_sample', 'one')).toBe(true);
    expect(table.isFirst('__opt_sample', 'two')).toBe(false);
    expect(table.get('__opt_sample')).toEqual({ key: 'one' });
  });
});
