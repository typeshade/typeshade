import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const ASSERTIONS: Readonly<Record<string, (value: string, type: string) => string>> = {
  'x as T': (value, type) => `(${value} as ${type})`,
  '<T>x': (value, type) => `(<${type}>${value})`,
  '<T>(x)': (value, type) => `(<${type}>(${value}))`,
  '<T>x as T': (value, type) => `(<${type}>${value} as ${type})`,
};

type Assert = (value: string, type: string) => string;

const OBJECTS = `interface P { a: f32; b: f32 }
let g: P = { a: 1., b: 2. };
function id(p: P): P { return p; }
function put(): void { g = { a: 7., b: 8. }; }
function set(p: P): void { p.a = 9.; }
`;

const VALUES: Readonly<Record<string, readonly [(assert: Assert) => string, number]>> = {
  'a name of an object that another one replaces': [
    (as) => `const q = ${as('g', 'P')}; put(); return q.a * 10. + g.a;`,
    17,
  ],
  'a name of an object that a call gives back': [
    (as) => `const q = ${as('id(g)', 'P')}; return q.a;`,
    1,
  ],
  'an argument that the function writes': [(as) => `set(${as('g', 'P')}); return g.a;`, 9],
  'a new object that it writes': [
    (as) => `const q = ${as('{ a: 1., b: 2. }', 'P')}; q.a = 9.; return q.a;`,
    9,
  ],
  'a new list that it writes': [
    (as) => `const q = ${as('[1., 2.]', 'array<f32, 2>')}; q[0] = 9.; return q[0];`,
    9,
  ],
  'a function that a name holds': [
    (as) => `const h = ${as('id', '(p: P) => P')}; return h(g).a;`,
    1,
  ],
};

const REFUSED: Readonly<Record<string, (assert: Assert) => string>> = {
  'an object that the same function replaces': (as) =>
    `const q = ${as('g', 'P')}; g = { a: 7., b: 8. }; return q.a + g.a;`,
  'a second place for one object': (as) =>
    `const l: array<P, 2> = [${as('g', 'P')}, { a: 3., b: 4. }]; l[0].a = 9.; return g.a;`,
  'a write straight through it': (as) => `${as('g', 'P')}.a = 9.; return g.a;`,
  'a number that it does not convert': (as) => `return f32(${as('1.5', 'i32')});`,
};

const program = (body: string): string => `"use typeshade";
${OBJECTS}export function f(): f32 { g = { a: 1., b: 2. }; ${body} }
`;

describe('<T>x is x as T', () => {
  for (const [spelling, assert] of Object.entries(ASSERTIONS)) {
    it(`gives the value of TypeScript as ${spelling}`, () => {
      for (const [body, want] of Object.values(VALUES))
        takesAsTypeScript(program(body(assert)), 'f', [], want);
    });
  }

  for (const [name, body] of Object.entries(REFUSED)) {
    it(`refuses ${name} in each spelling`, () => {
      const codes = Object.values(ASSERTIONS).map((assert) =>
        compile(program(body(assert)))
          .diagnostics.filter((d) => d.category === 'error')
          .map((d) => d.code),
      );
      expect(codes[0]).not.toEqual([]);
      for (const other of codes) expect(other).toEqual(codes[0]!);
    });
  }

  it('is asked in one file, so that no pass knows one spelling alone', () => {
    const src = new URL('../../../', import.meta.url);
    const asking = ['compiler', 'language-service']
      .flatMap((dir) =>
        readdirSync(new URL(dir, src), { recursive: true, encoding: 'utf8' }).map(
          (path) => `${dir}/${path.replaceAll('\\', '/')}`,
        ),
      )
      .filter((path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
      .filter((path) =>
        /\bis(?:AsExpression|TypeAssertion)\(/.test(readFileSync(new URL(path, src), 'utf8')),
      );
    expect(asking).toEqual(['compiler/ts/syntax/wrapper.ts']);
  });
});
