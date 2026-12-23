// Verifies: Rule 6.12, Rule 7.9

import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = `"use typeshade";
declare function more(x: f32): bool;
declare function count(): i32;
function half(): i32 { return count() / 2; }
`;

const loop = (shown: string, supplied: string): string =>
  `A loop runs "${shown}" on every iteration, and ${supplied}: a call of it in a loop condition ` +
  `or update is not supported yet. Call it into a let before the loop, or at the end of the ` +
  `body, and compare that.`;

const body = (head: string): string =>
  `${D}export function g(): f32 { let p = 0.; ${head} { p += 1.; } return p; }\n`;

describe('a host function in a loop (D5)', () => {
  it('refuses it in a condition', () => {
    bothRefuse(body('while (more(p))'), 'TS8006', loop('more(p)', 'the host supplies it'));
    bothRefuse(
      body('for (let i = 0; i < count(); i++)'),
      'TS8006',
      loop('count()', 'the host supplies it'),
    );
  });

  it('refuses a function that reaches one', () => {
    bothRefuse(
      body('for (let i = 0; i < half(); i++)'),
      'TS8006',
      loop('half()', 'it reaches a function the host supplies'),
    );
  });

  it('takes the call before the loop and in its body', () => {
    bothTake(body('const n = count(); for (let i = 0; i < n; i++)'), {
      allowedWarnings: ['Backend emit failed: the module needs host symbols'],
    });
  });
});
