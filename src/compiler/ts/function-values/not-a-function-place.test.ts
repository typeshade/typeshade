// Verifies: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';

const HEAD = `"use typeshade";
type F = () => f32;
interface S { a: f32 }
interface H { g: F }
type U = { k: 'a'; a: f32 } | { k: 'b'; b: f32 };
function one(): f32 { return 1.; }
function takes(xs: array<f32, 1>): f32 { return xs[0]; }
`;

const entry = (body: string): string => `const g: F = one; ${body} return vec4(1.);`;

const program = (body: string, declarations = ''): string =>
  `${HEAD}${declarations}@fragment export function fs(): vec4 { ${entry(body)} }`;

const got = (list: string, element: string): string =>
  `typeshade TS8003: ${list} element 0 must be ${element}, got () => f32. ` +
  'There is no implicit conversion.';

function bothSay(source: string, said: string): void {
  const halves = bothHalves(source);
  expect(halves.compiler).toEqual([said]);
  expect(halves.editor).toContain(said);
}

describe('a held function in a list whose elements are not functions', () => {
  it.each([
    ['a scalar', 'const xs: array<f32, 2> = [g, 2.];', 'array<f32, 2>', 'f32'],
    ['a boolean', 'const xs: array<bool, 1> = [g];', 'array<bool, 1>', 'bool'],
    ['a vector', 'const xs: array<vec2, 1> = [g];', 'array<vec2, 1>', 'vec2'],
    ['a struct', 'const xs: array<S, 1> = [g];', 'array<S, 1>', 'S'],
    [
      'a union',
      'const xs: array<U, 1> = [g];',
      "array<{ k: 'a'; a: f32 } | { k: 'b'; b: f32 }, 1>",
      "{ k: 'a'; a: f32 } | { k: 'b'; b: f32 }",
    ],
    [
      'an optional scalar',
      'const xs: array<f32 | undefined, 1> = [g];',
      'array<f32 | undefined, 1>',
      'f32 | undefined',
    ],
    ['a tuple', 'const xs: [f32, f32] = [g, 2.];', 'array<f32, 2>', 'f32'],
    ['parentheses', 'const xs: array<f32, 1> = [(g)];', 'array<f32, 1>', 'f32'],
    [
      'a field',
      'const h: H = { g: one }; const xs: array<f32, 1> = [h.g];',
      'array<f32, 1>',
      'f32',
    ],
    ['a choice', 'const xs: array<f32, 1> = [true ? g : one];', 'array<f32, 1>', 'f32'],
    ['the name of the function', 'const xs: array<f32, 1> = [one];', 'array<f32, 1>', 'f32'],
    ['an argument', 'const x = takes([g]);', 'array<f32, 1>', 'f32'],
  ])('%s', (_, body, list, element) => {
    bothSay(program(body), got(list, element));
  });

  it('a returned list', () => {
    bothSay(
      program(
        'const x = made();',
        `function made(): array<f32, 1> { const g: F = one; return [g]; }\n`,
      ),
      got('array<f32, 1>', 'f32'),
    );
  });
});

describe('its valid neighbours', () => {
  it.each([
    ['the call of the function', 'const xs: array<f32, 2> = [g(), 2.]; return vec4(xs[0]);'],
    ['a list of functions', 'const xs: array<F, 2> = [g, one]; return vec4(xs[0]());'],
  ])('%s', (_, body) => {
    const source = `${HEAD}@fragment export function fs(): vec4 { const g: F = one; ${body} }`;
    const { result } = bothTake(source);
    expect(compileModule(result.module!).fns['fs']!()).toEqual([1, 1, 1, 1]);
  });
});
