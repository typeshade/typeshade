// Verifies: Rule 8.17, Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { takesAsTypeScript, typescriptValue } from '../../../../testing/typescript-value.js';

const program = (outer: string, body: string): string => `"use typeshade";
type F = (a: f32) => f32;
function g(a: f32): f32 { return a + 1.; }
function h(a: f32): f32 { return a * 3.; }
function pick(x: f32): F | undefined { return x > 1. ? g : undefined; }
function ap(x: f32, q: F): f32 { return q(x); }
export function f(x: f32): f32 { ${outer} ${body} }
`;

function runs(source: string): void {
  for (const x of [0, 2]) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
}

const OUTER: Record<string, string> = {
  'a held function': 'const v: F = x > 1. ? g : h;',
  'an optional function': 'const v = pick(x);',
  'a number': 'const v = x;',
};

const INNER: Record<string, string> = {
  'an arrow function': 'const v = (a: f32): f32 => a * 11.;',
  'a declaration': 'function v(a: f32): f32 { return a * 11.; }',
};

const USES: Record<string, string> = {
  'is called': 'return v(x);',
  'is held': 'const q: F = v; return q(x);',
  'is handed over': 'return ap(x, v);',
  'is an arm of a choice': 'return (x > 1. ? v : h)(x);',
  'is an element': 'const a: array<F, 2> = [v, h]; return a[0](x);',
  'is called in a closure': 'const r = (): f32 => v(x) + 1.; return r();',
  'is hidden in its turn': '{ const v = 5.; return v + x; }',
};

describe('a function of a block hides the variable of its name around the block', () => {
  for (const [outer, declaration] of Object.entries(OUTER)) {
    for (const [inner, fn] of Object.entries(INNER)) {
      it.each(Object.keys(USES))(`${inner} inside ${outer}: %s`, (use) => {
        runs(program(declaration, `{ ${fn} ${USES[use]!} }`));
      });
    }
  }

  it.each([
    [
      'a loop',
      'let s = 0.; for (let i = 0; i < 2; i++) { const v = (a: f32): f32 => a * 11.; s += v(x); } return s;',
    ],
    [
      'a case',
      'switch (i32(x)) { case 0: const v = (a: f32): f32 => a + 11.; return v(x); default: return 4.; }',
    ],
    [
      'two blocks',
      'let s = 0.; { const v = (a: f32): f32 => a * 11.; s = v(x); } { const v = (a: f32): f32 => a - 1.; s += v(x); } return s;',
    ],
    [
      'a call ahead of the declaration',
      '{ return v(x); function v(a: f32): f32 { return a * 11.; } }',
    ],
    [
      'the variable after the block',
      'let s = 0.; { const v = (a: f32): f32 => a * 11.; s = v(x); } return s + v(x);',
    ],
  ])('in %s', (_, body) => {
    runs(program(OUTER['a held function']!, body));
  });

  it('under "??" too', () => {
    runs(
      program(
        OUTER['an optional function']!,
        `{ ${INNER['an arrow function']!} return (v ?? h)(x); }`,
      ),
    );
  });
});
