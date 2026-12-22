// Verifies: Rule 5.1, Rule 12.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (expression: string, type = 'u32'): string =>
  `"use typeshade";\nexport function f(x: ${type}): ${type} { return ${expression}; }`;

const sentence = (bare: string, written: string): string =>
  `A number has no type suffix. Write "${bare}" in place of "${written}": its type comes from where it is used.`;

describe('a type suffix on a number', () => {
  it('is refused once in both halves, with the number to write', () => {
    bothRefuse(program('x + 1u'), 'TS8099', sentence('1', '1u'));
  });

  it('is refused for a hexadecimal number', () => {
    bothRefuse(program('x + 0xFFu'), 'TS8099', sentence('0xFF', '0xFFu'));
  });

  it('is refused for a number with separators', () => {
    bothRefuse(program('x + 1_000u'), 'TS8099', sentence('1_000', '1_000u'));
  });

  it('is refused once beside a declaration that the suffix looks like', () => {
    bothRefuse(
      '"use typeshade";\nexport function f(x: u32): u32 { const u = 2u; return x + u; }',
      'TS8099',
      sentence('2', '2u'),
    );
  });

  it('is refused for a float suffix', () => {
    bothRefuse(program('x + 1.0f', 'f32'), 'TS8099', sentence('1.0', '1.0f'));
  });

  it('is refused for each suffix of WGSL', () => {
    for (const suffix of ['u', 'i', 'f', 'h']) {
      bothRefuse(program(`x + 2${suffix}`), 'TS8099', sentence('2', `2${suffix}`));
    }
  });
});

describe('the neighbours of that refusal stay accepted', () => {
  it('takes the bare number beside a u32 operand', () => {
    bothTake(program('x + 1'));
  });

  it('takes a hexadecimal number whose last digit is f', () => {
    bothTake(program('x + 0x1f'));
  });

  it('takes a number with an exponent', () => {
    bothTake(program('x + 1e3', 'f32'));
  });

  it('does not rename a suffix letter that more identifier characters follow', () => {
    const parseError =
      'typeshade TS8030: An identifier or keyword cannot immediately follow a numeric literal.';
    for (const written of ['1ux', '1uu', '1u2', '1f_']) {
      const halves = bothHalves(program(`x + ${written}`));
      expect(halves.compiler).toEqual([parseError]);
      expect(halves.editor.some((d) => d.startsWith('typeshade TS8099'))).toBe(false);
    }
  });
});
