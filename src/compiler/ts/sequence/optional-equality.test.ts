// Verifies: Rule 7.9, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake, NO_LIBRARY_WARNING } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const program = (body: string): string => `"use typeshade";
export function t(k: f32): f32 {
  let g: f32 = 1.;
  let n: f32 = 0.;
  let e: f32 | undefined;
  let o: f32 | undefined = 1.;
  const flip = (): f32 | undefined => { g = 2.; n += 1.; return 2.; };
  const flipO = (): f32 | undefined => { o = 2.; return 2.; };
  const plain = (): f32 => { g = 2.; n += 1.; return 2.; };
  ${body}
}`;

describe('an equality with an optional runs its sides as written (Rule 7.9, Rule 7.10)', () => {
  it.each([
    ['return g === flip() ? 1. : 0.;', 0],
    ['return g !== flip() ? 1. : 0.;', 1],
    ['return g == flip() ? 1. : 0.;', 0],
    ['return g != flip() ? 1. : 0.;', 1],
    ['return o === flipO() ? 1. : 0.;', 0],
    ['return g + 0. === flip() ? 1. : 0.;', 0],
    ['return g === flip() === false ? 1. : 0.;', 1],
    ['return k > 0. && g === flip() ? 1. : 0.;', 0],
    ['if (g === flip()) { return 1.; } return g * 10.;', 20],
    ['return (e === plain() ? 1. : 0.) + n * 10.;', 10],
    ['return (plain() === e ? 1. : 0.) + n * 10.;', 10],
    ['return (e !== plain() ? 1. : 0.) + n * 10.;', 11],
    ['o = undefined; return (o === plain() ? 1. : 0.) + n * 10.;', 10],
    ['while (e === plain()) { n += 100.; } return n;', 1],
    ['while (plain() === e) { n += 100.; } return n;', 1],
    ['return flip() === g ? 1. : 0.;', 1],
    ['while (o === flipO()) { n += 100.; } return n + (o ?? 0.);', 2],
  ])('%s', (body, want) => {
    takesAsTypeScript(program(body), 't', [1], want);
  });

  it.each([
    ['===', 0],
    ['!==', 1],
  ])('compares the vector read before the call: %s', (operator, want) => {
    const source = `"use typeshade";
export function t(k: f32): f32 {
  let g: vec2 = vec2(1.);
  const flip = (): vec2 | undefined => { g = vec2(2.); return vec2(2.); };
  const r = g ${operator} flip();
  return r.x ? 1. : 0.;
}`;
    const { result } = bothTake(source, {
      allowedWarnings: [NO_LIBRARY_WARNING],
    });
    expect(result.eval('t', [1])).toBe(want);
  });
});
