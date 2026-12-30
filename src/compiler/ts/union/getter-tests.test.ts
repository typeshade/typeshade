// Verifies: Rule 6.12, Rule 7.10
import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const tested = (mark: string): string => `"use typeshade";
${mark}declare function h(x: f32): f32;
class G { v: f32 = 1.; get kind(): 'a' | 'b' { return h(this.v) > 0. ? 'a' : 'b'; } }
class O { kind: 'c' = 'c'; w: f32 = 2.; }
export function k(xs: array<f32>): void {
  let u: G | O = new G();
  if (xs[1] > 5.) { u = new O(); }
  if (u.kind === 'c') { xs[0] = 9.; }
}`;

describe('a getter that a test of a union decides without running it', () => {
  it('may be left out where it calls a @pure host function', () => {
    bothTake(tested('@pure '), {
      allowedWarnings: ['TS8070', 'Backend emit failed: the module needs host symbols'],
    });
  });

  it('may not be left out where it calls a host function with no mark', () => {
    bothRefuse(
      tested(''),
      'TS8003',
      '"u" is "G | O" here, and ".kind" needs one of its members. Test it first, ' +
        '"if (u instanceof G)" or "if (u instanceof O)".',
    );
  });
});
