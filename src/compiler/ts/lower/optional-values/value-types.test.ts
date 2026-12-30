// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { takesAsTypeScript, typescriptValue } from '../../../../testing/typescript-value.js';

const agrees = (declarations: string, body: string): void => {
  const source = `"use typeshade";
type T = f32 | undefined;
function some(x: f32): T { if (x > 1.) { return undefined; } return x; }
function ask(h: () => f32): f32 { return h(); }
${declarations}
export function f(x: f32): f32 { const t = some(x); ${body} }
`;
  for (const x of [0.5, 2.5])
    takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
};

const HEAD = 'function g<A extends T>(a: A, n: f32, x: f32): f32';
const INNER = 'let r = 0.; if (n > 0.) { r = g(x, n - 1., x); }';

describe('a copy of a value that may be absent, in a body built inside its own build (Rule 7.10)', () => {
  it.each([
    ['a const', `const q: T = a; ${INNER} const p = q; return r * 100. + (p ?? 5.);`],
    [
      'a function inside the body',
      `const q: T = a; const own = (): f32 => { const p = q; return p ?? 5.; }; ${INNER} return r * 100. + own();`,
    ],
    [
      'a function handed on',
      `const q: T = a; ${INNER} return r * 100. + ask(() => { const p = q; return p ?? 5.; });`,
    ],
  ])('%s', (_name, body) => {
    agrees(`${HEAD} { ${body} }`, 'return g(t, 1., x);');
  });

  it('a generic method', () => {
    agrees(
      `class M { g<A extends T>(a: A, n: f32, x: f32): f32 {
  const q: T = a; let r = 0.; if (n > 0.) { r = this.g(x, n - 1., x); } const p = q; return r * 100. + (p ?? 5.);
} }`,
      'return new M().g(t, 1., x);',
    );
  });

  it('a loop in a function called with one member and then with the union', () => {
    agrees(
      'function g<A extends T>(a: A): f32 { let q: T = 1.; let s = 0.; for (let i = 0; i < 2; i++) { const p = q; s = s * 3. + (p ?? 5.); q = a; } return s; }',
      'const i = g(x); return i * 100. + g(t);',
    );
  });
});
