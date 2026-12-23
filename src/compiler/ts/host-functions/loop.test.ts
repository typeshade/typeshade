// Verifies: Rule 6.12, Rule 7.9

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = `"use typeshade";
declare function more(x: f32): bool;
declare function count(x: f32): i32;
declare function depth(x: f32): f32;
declare function step(): i32;
function halved(): i32 { return count(1.) / 2; }
`;

const body = (head: string, inner = 'p += 1.;'): string =>
  `${D}@fragment export function fs(q: location<0, f32>): location<0, vec4> { let p = 0.; ${head} { ${inner} } return vec4(p); }\n`;

const condition = (shown: string, what: string): string =>
  `A while condition runs "${shown}" on every iteration, and ${what} can stand there only as ` +
  `one side of the comparison. Compare the call alone against the bound, or call it into a let ` +
  `at the end of the body and compare that.`;

const DIRECT = 'a call of a function the host supplies';

const textsOf = (source: string): readonly string[] => {
  const { result } = bothTake(source);
  return [result.wgsl!, result.glsl!.fragment];
};

const count = (text: string, call: string): number => text.split(call).length - 1;

describe('a host function as one side of a loop comparison (Rule 7.9)', () => {
  const rows: readonly (readonly [string, string, string])[] = [
    ['the bound of a for', 'for (let i = 0; i < count(p); i++)', '(i < count(p))'],
    ['the left side of a while', 'while (depth(q) > 0.)', '(depth(q) > 0.0)'],
    ['a helper that reaches one', 'for (let i = 0; i < halved(); i++)', '(i < halved())'],
  ];
  for (const [name, head, header] of rows) {
    it(`stays in the condition as ${name}, on both targets`, () => {
      for (const text of textsOf(body(head))) expect(count(text, header)).toBe(1);
    });
  }

  it('runs before a host call of the body, on both targets', () => {
    for (const text of textsOf(body('for (let i = 0; i < count(q); i++)', 'p += depth(q);'))) {
      expect(count(text, 'count(q)')).toBe(1);
      expect(count(text, 'depth(q)')).toBe(1);
      expect(text.indexOf('count(q)')).toBeLessThan(text.indexOf('depth(q)'));
    }
  });

  it('refuses the call alone, and names it as the host one', () => {
    bothRefuse(body('while (more(p))'), 'TS8006', condition('more(p)', DIRECT));
  });

  it('refuses two calls, a call in an argument and a call in an expression', () => {
    bothRefuse(body('while (depth(p) > depth(q))'), 'TS8006', condition('depth(p)', DIRECT));
    bothRefuse(
      body('for (let i = 0; i < count(depth(q)); i++)'),
      'TS8006',
      condition('count(depth(q))', DIRECT),
    );
    bothRefuse(
      body('for (let i = 0; i < count(q) + 1; i++)'),
      'TS8006',
      condition('count(q)', DIRECT),
    );
  });

  it('refuses it in a loop update', () => {
    bothRefuse(
      body('for (let i = 0; i < 4; i += step())'),
      'TS8006',
      'A loop update runs "step()", and a call that reaches a function the host supplies is not ' +
        'supported yet there. Call it at the end of the body.',
    );
  });
});

describe('a for whose bound is a host global (Rule 7.5)', () => {
  const G = `declare const u_n: extern<i32>;\nfunction act(): void { step(); }\n`;
  const countedWith = (inner: string): boolean => {
    const source = body('for (let i = 0; i < u_n; i++)', inner).replace(D, D + G);
    const { result } = bothTake(source);
    const loop = result.module.funcs.at(-1)!.body.find((s) => s.s === 'for');
    return loop?.s === 'for' && loop.counted !== undefined;
  };

  it('is a counted loop when no host function runs in it', () => {
    expect(countedWith('p += 1.;')).toBe(true);
  });

  it('is not a counted loop when a host function can write the bound', () => {
    expect(countedWith('step();')).toBe(false);
    expect(countedWith('act();')).toBe(false);
  });
});
