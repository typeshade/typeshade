// Verifies: Rule 8.18, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';

const GENERIC = 'function m<T extends f32>(a: T): f32 { return a * 5.; }\n';
const PLAIN = 'function m(a: f32): f32 { return a * 5.; }\n';
const APPLY = 'function ap(k: (a: f32) => f32, x: f32): f32 { return k(x); }\n';
const W = 'const w = (a: f32): f32 => g(a);';

const file = (top: string, body: string): string =>
  `"use typeshade";\n${top}export function f(x: f32): f32 { ${body} }\n`;

const read = '"g" is read before its declaration. Declare it above this line.';
const called = (name: string): string =>
  `"${name}" reads "g", which is not declared yet where "${name}" is called: a let or a const is ` +
  `not there before its declaration, and TypeScript throws. Call "${name}" after "g" is declared.`;
const written =
  'The function written here reads "g", which is not declared yet where it runs: a let or a const ' +
  'is not there before its declaration, and TypeScript throws. Declare "g" above this call.';

function refuses(source: string, texts: readonly string[]): void {
  const halves = bothHalves(source);
  const want = texts.map((text) => `typeshade TS8022: ${text}`);
  expect(halves.compiler).toEqual(want);
  expect(halves.editor).toEqual(want);
}

describe('a local alias of a generic function that is read above its line (issue #3339)', () => {
  it.each([
    ['by another alias', 'const h = g; const g = m; return h(x);', [read]],
    ['by a typed const', 'const h: (a: f32) => f32 = g; const g = m; return h(x);', [read]],
    ['by an alias in the same list', 'const h = g, g = m; return h(x);', [read]],
    ['by a function that is called', `${W} const y = w(x); const g = m; return y;`, [called('w')]],
    [
      'by a function that another one calls',
      `${W} const v = (a: f32): f32 => w(a); const y = v(x); const g = m; return y;`,
      [called('v')],
    ],
    [
      'by a declared function',
      'const y = w(x); const g = m; function w(a: f32): f32 { return g(a); } return y;',
      [called('w')],
    ],
    [
      'by a function that is handed over',
      `${W} const y = ap(w, x); const g = m; return y;`,
      [called('w')],
    ],
    [
      'by an arrow that is handed over',
      'const y = ap((a) => g(a), x); const g = m; return y;',
      [written],
    ],
    [
      'in a block',
      `let y = 0.; if (x > 0.) { ${W} y = w(x); const g = m; y += g(x); } return y;`,
      [called('w')],
    ],
    [
      'by two calls',
      `${W} const y = w(x); const z = w(y); const g = m; return z;`,
      [called('w'), called('w')],
    ],
  ])('is refused as the alias of a plain function is: %s', (_, body, texts) => {
    refuses(file(APPLY + PLAIN, body), texts);
    refuses(file(APPLY + GENERIC, body), texts);
  });

  it('is refused once in a function that is compiled in two copies', () => {
    const top = `${GENERIC}function h<U extends f32 | i32>(u: U, x: f32): f32 { ${W} const y = w(x); const g = m; return y; }\n`;
    refuses(file(top, 'return h(x, x) + h(i32(1), x);'), [called('w')]);
  });

  it('is refused where it is handed over', () => {
    refuses(file(APPLY + GENERIC, 'const y = ap(g, x); const g = m; return y;'), [read]);
  });

  it('is refused where the name is of a local arrow function that is generic', () => {
    refuses(file('', 'const h = g; const g = <T extends f32>(a: T): f32 => a * 5.; return h(x);'), [
      read,
    ]);
  });

  it.each([
    ['a function that is called below it', `${W} const g = m; return w(x);`],
    [
      'a function around it',
      `const o = (z: f32): f32 => { ${W} return w(z); }; const g = m; return o(x);`,
    ],
    [
      'a function whose name another function reads',
      `const h = (): f32 => w(x); ${W} const g = m; return h();`,
    ],
    ['the alias of an outer block', 'const g = m; let y = 0.; if (x > 0.) { y = g(x); } return y;'],
  ])('is taken in %s', (_, body) => {
    for (const top of [PLAIN, GENERIC]) {
      expect(bothTake(file(top, body)).result.eval('f', [2])).toBe(10);
    }
  });
});
