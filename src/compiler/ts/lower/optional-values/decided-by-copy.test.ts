// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../../testing/typescript-value.js';

const program = (functions: string, body: string): string => `"use typeshade";
type T = f32 | undefined;
${functions}
export function f(x: f32): f32 { const t: T = x > 1. ? undefined : x; ${body} }
`;

describe('a test for undefined where a type argument decides whether the value may be absent (Rule 7.10)', () => {
  it.each([
    ['a parameter', 'if (a === undefined) { return 8.; } return a + 1.;'],
    ['a choice', 'return a !== undefined ? 5. : 7.;'],
    ['a test for null', 'return a == null ? 5. : 7.;'],
    ['a name of a parameter', 'const p = a; if (p !== undefined) { return p * 2.; } return 7.;'],
    [
      'a name of a typed name',
      'const q: T = a; const p = q; if (p === undefined) { return 8.; } return p + 1.;',
    ],
  ])('%s', (_name, body) => {
    const source = program(
      `function g<A extends T>(a: A): f32 { ${body} }`,
      'return g(x) * 100. + g(t);',
    );
    for (const x of [0.5, 2.5])
      takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });

  it('a parameter with its own type in the same function is refused', () => {
    bothRefuse(
      program(
        'function g<A extends T>(a: A, b: f32): f32 { return b === undefined ? 8. : 5.; }',
        'return g(t, x);',
      ),
      'TS8003',
      '"b" is an f32, which is always there, so comparing it with undefined is never true. ' +
        'Declare it "f32 | undefined" if it may be absent, or drop the test.',
    );
  });
});
