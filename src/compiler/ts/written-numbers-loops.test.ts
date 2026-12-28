// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { HEAD, valuesOf } from '../../testing/written-places.js';

const loop = (start: string, test: string, step: string, decls = ''): string =>
  `${HEAD}${decls}export function f(): f32 { let n: f32 = 0.; ` +
  `for (let x = ${start}; x ${test}; x += ${step}) { n += 1.; } return n; }\n`;

const trips = (start: number, bound: number, step: number): number => {
  let count = 0;
  for (let x = start; x < bound; x += step) count++;
  return count;
};

const floored = Math.floor(0.7 / 0.1);
const EXPRESSION = 'floor(0.7 / 0.1)';
const NAMED = `const N = ${EXPRESSION};\n`;

type Header = (value: string, decls?: string) => string;

const ACCEPTED: readonly (readonly [string, Header, number])[] = [
  ['the start', (v, d) => loop(v, '< 9.', '1.', d), trips(floored, 9, 1)],
  ['the bound', (v, d) => loop('0.', `< ${v}`, '1.', d), trips(0, floored, 1)],
  ['the step', (v, d) => loop('0.', '< 20.', v, d), trips(0, 20, floored)],
];

describe('a header with written numbers gets the verdict of the header with the literal', () => {
  it.each(ACCEPTED)('as %s', (_part, header, count) => {
    for (const source of [header(`${floored}.`), header(EXPRESSION), header('N', NAMED)]) {
      expect(valuesOf(bothTake(source))).toEqual({ f32: count, f64: count });
    }
  });

  it('as a bound that the counter steps over', () => {
    const half = floored * 0.5;
    const literal = bothHalves(loop('0.', `!== ${half}.`, '0.875'));
    const sentence =
      'for (x = 0; x != 3; x += 0.875) does not exit: "x += 0.875" leaves "x" at 16777216 in f32.';
    expect(literal.compiler).toEqual([`typeshade TS8007: ${sentence}`]);
    bothRefuse(loop('0.', `!== ${half}.`, '0.875'), 'TS8007', sentence);
    bothRefuse(loop('0.', `!== ${EXPRESSION} * 0.5`, '0.875'), 'TS8007', sentence);
    bothRefuse(loop('0.', '!== N * 0.5', '0.875', NAMED), 'TS8007', sentence);
  });
});

describe('a name whose value is an f32 can make a header refused', () => {
  it('a floor of a fract that rounds up to 1', () => {
    bothRefuse(
      loop('0.', '< floor(B)', '1.', 'const B = fract(4.35 * 100.);\n'),
      'TS8007',
      'for (x = 0; x < 0; x += 1) runs 1 time in f32 and 0 times as written: the bound is 1 in ' +
        'f32, not 0. Count in an integer: start the counter with i32(...) or u32(...).',
    );
  });
});
