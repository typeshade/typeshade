// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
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
