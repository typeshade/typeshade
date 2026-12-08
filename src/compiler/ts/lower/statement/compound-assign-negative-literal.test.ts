import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const body = (type: string, statement: string): string =>
  `"use typeshade"\nexport function g(a: ${type}): ${type} { let b = a; ${statement} return b; }\n`;

describe('a compound assignment of a negative integer literal to an integer (Rule 5.1, OD-12)', () => {
  const forms: readonly (readonly [string, string, RegExp])[] = [
    ['i32', 'b += -1;', /b = \(b \+ -1\);|b \+= -1;/],
    ['i32', 'b -= -1;', /b = \(b - -1\);|b -= -1;/],
    ['i32', 'b *= -2;', /b = \(b \* -2\);|b \*= -2;/],
    ['i32', 'b += -2147483648;', /-2147483648/],
  ];

  for (const [type, statement, emitted] of forms) {
    it(`takes ${statement} on an ${type}, as ${statement.replace(/(\S+) (\S)= /, '$1 = $1 $2 ')} does`, () => {
      const h = bothTake(body(type, statement));
      expect(h.result.wgsl).toMatch(emitted);
    });
  }

  it('takes a negated integer variable, as before', () => {
    bothTake(body('i32', 'b += -a;'));
  });

  it('refuses a negative literal that no u32 holds, with the sentence of the range', () => {
    bothRefuse(
      body('u32', 'b += -1;'),
      'TS8003',
      'The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).',
    );
  });

  it('refuses a literal below the i32 range, with the sentence of the range', () => {
    bothRefuse(
      body('i32', 'b += -2147483649;'),
      'TS8003',
      'The value has to fit: -2147483649 is outside i32, which holds -2147483648 to 2147483647 (§13).',
    );
  });
});
