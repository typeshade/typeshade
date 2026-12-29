// Verifies: Rule 4.2
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const h = (source: string): unknown[] => {
  const { module } = bothTake(`"use typeshade";\n${source}`).result;
  return [compileModule, compileModuleJs].map((make) => make(module).fns['h']!(5));
};

const DECLARED = {
  'a function': 'function g(y: f32): f32 { return y + 1000.; }',
  'a generic function': 'function g<T>(y: T): T { return y; }',
  'no function': '',
};
const CALLS =
  'export function h(x: f32): f32 { return on((e) => e * 2.) + on((e) => e * 3.) * 100.; }';

describe.each(Object.entries(DECLARED))(
  'a method of an object literal calls the function its outer function takes, beside %s of its name (#2905)',
  (_, declared) => {
    it.each([
      ['a method', 'm(y: f32): f32 { return g(y); }', 'o.m(41.)'],
      ['a method with no written result', 'm(y: f32) { return g(y); }', 'o.m(41.)'],
      ['a getter', 'get m(): f32 { return g(41.); }', 'o.m'],
      [
        'a function handed on',
        'm(y: f32): f32 { const a = [y, 2.]; return a.map(g)[0]!; }',
        'o.m(41.)',
      ],
    ])('in %s', (_name, member, read) => {
      const source = `${declared}
function on(g: (p: f32) => f32): f32 { const o = { v: 1., ${member} }; return ${read}; }
${CALLS}`;
      expect(h(source)).toEqual([12382, 12382]);
    });
  },
);

it('a builtin of the same name does not run in its place', () => {
  const source = `function on(sqrt: (p: f32) => f32): f32 {
  const o = { v: 1., m(y: f32): f32 { return sqrt(y); } };
  return o.m(16.);
}
export function h(x: f32): f32 { return on((e) => e * 2.); }`;
  expect(h(source)).toEqual([32, 32]);
});

it('a function that captures a variable is refused, and the function of the file does not run', () => {
  bothRefuse(
    `"use typeshade";
function g(y: f32): f32 { return 13.; }
function on(g: (p: f32) => f32): f32 {
  const o = { v: 1., m(y: f32): f32 { return g(y); } };
  return o.m(41.);
}
export function h(x: f32): f32 { return on((e) => e * x); }`,
    'TS8022',
    '"g" reads "x", a variable of another function that the code here does not hold, which is ' +
      'not supported yet: keep "x" in a module variable, or make this call outside the object ' +
      'literal.',
  );
});
