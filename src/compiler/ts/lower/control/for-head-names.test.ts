// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../../testing/typescript-value.js';

const program = (loop: string): string => `"use typeshade";
class R { l: array<f32, 2> = [1., 2.]; }
class P { k: array<f32, 2> = [1., 2.]; r: R = new R(); me(): P { return this; } }
let gp: P;
export function f(x: f32): f32 {
  gp = new P();
  const p = new P();
  const ls = [1., 2.];
  let t = 0.;
  let i = 0;
  ${loop}
  return t;
}
`;

const REPLACED =
  '"s" names "p.k", and this statement puts another object there while "s" is still used. That is ' +
  'not supported yet (change 0142, stage 2). Read what you need from "s" before this statement.';

const takes = (loop: string, want: number): void => {
  const source = program(loop);
  expect(typescriptValue(source, 'f', [1])).toBe(want);
  takesAsTypeScript(source, 'f', [1], want);
};

describe('a const name of an object in the head of a for (Rule 8.8, rule 1)', () => {
  it.each([
    ['a field', 'for (const s = p.k; i < 2; i++) { t += s[0]; }', 2],
    ['a field of a module variable', 'for (const s = gp.k; i < 2; i++) { t += s[0]; }', 2],
    ['an object', 'for (const s = p; i < 2; i++) { t += s.k[0]; }', 2],
    ['a local list', 'for (const s = ls; i < 2; i++) { t += s[0]; }', 2],
    ['an object in a field', 'for (const s = p.r; i < 2; i++) { t += s.l[0]; }', 2],
    ['what a call gives back', 'for (const s = p.me().k; i < 2; i++) { t += s[0]; }', 2],
    ['no step', 'for (const s = p.k; i < 2;) { t += s[0]; i++; }', 2],
    ['two names', 'for (const s = p.k, u = p.r; i < 2; i++) { t += s[0] + u.l[1]; }', 6],
    ['a name and a number', 'for (const s = p.k, n = 2; i < n; i++) { t += s[0]; }', 2],
    ['a read in the test', 'for (const s = p.k; f32(i) < s[1]; i++) { t += 1.; }', 2],
    ['a loop that does not run', 'for (const s = p.k; i < 0; i++) { t += s[0]; }', 0],
    [
      'an element whose index changes',
      'const ps = [new P(), new P()]; ps[1].k[0] = 5.; for (const s = ps[i].k; i < 2; i++) { t += s[0]; }',
      2,
    ],
    ['a new object', 'for (const s = new P(); i < 2; i++) { t += s.k[0]; }', 2],
  ])('takes %s', (_kind, loop, want) => {
    takes(loop, want);
  });

  it('writes into the object that it names', () => {
    takes('for (const s = p.k; i < 2; i++) { s[0] += 3.; } t = p.k[0];', 7);
    takes('for (const s = p.k; i < 2; i++) { p.k[0] += 3.; t = s[0]; }', 7);
  });
});

describe('a name of a function in the head of a for', () => {
  it.each([
    ['an arrow function', 'for (const s = (y: f32): f32 => y + 1.; i < 2; i++) { t += s(1.); }', 4],
    [
      'a function expression',
      'for (const s = function (y: f32): f32 { return y + 1.; }; i < 2; i++) { t += s(1.); }',
      4,
    ],
    ['a function of Math', 'for (const m = Math.max; i < 2; i++) { t += m(1., 2.); }', 4],
    ['a pattern over Math', 'for (const { max } = Math; i < 2; i++) { t += max(1., 2.); }', 4],
    ['one that captures', 'for (const s = (y: f32): f32 => y + x; i < 2; i++) { t += s(1.); }', 4],
  ])('takes %s', (_kind, loop, want) => {
    takes(loop, want);
  });
});

describe('a name in the head whose place gets another object (Rule 8.8, rule 5)', () => {
  it.each([
    ['in the body', 'for (const s = p.k; i < 2; i++) { t += s[0]; p.k = [8., 9.]; }'],
    ['in the step', 'for (const s = p.k; i < 2; p.k = [8., 9.]) { t += s[0]; i++; }'],
  ])('refuses it %s, and says only that', (_place, loop) => {
    bothRefuse(program(loop), 'TS8099', REPLACED);
  });
});

describe('a name that one head declares twice (Rule 7.5)', () => {
  it.each([
    'var s = p, s = gp',
    'var s = p.k, s = gp.k',
    'var s = new P(), s = p',
    'var s = 1., s = 2.',
    'const s = p, s = gp',
  ])('refuses %s', (declarations) => {
    const { compiler, editor } = bothHalves(
      program(`for (${declarations}; i < 2; i++) { t += 1.; }`),
    );
    const twice = 'typeshade TS8023: Duplicate binding "s" in this scope.';
    expect(compiler).toEqual([twice]);
    expect(editor).toContain(twice);
  });
});
