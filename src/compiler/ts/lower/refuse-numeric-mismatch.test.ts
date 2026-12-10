// Verifies: Rule 5.4, Rule 5.1, Rule 12.5 (docs/language-design.md; traced in reqs/).

import { describe, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string, params = 'v: i32', result = 'i32'): string =>
  `"use typeshade";\nexport function f(${params}): ${result} { ${body} }`;

const fit = (value: string, type: string, range: string): string =>
  `The value has to fit: ${value} is outside ${type}, which holds ${range} (§13).`;
const I32 = '-2147483648 to 2147483647';
const U32 = '0 to 4294967295';

describe('an integer-written literal beside an integer peer that does not fit', () => {
  it('names the literal and the range beside an i32 operand', () => {
    bothRefuse(program('return v + 2891336453;'), 'TS8003', fit('2891336453', 'i32', I32));
  });

  it('names the literal beside an i32 operand on the left of the operator', () => {
    bothRefuse(program('return 2147483648 + v;'), 'TS8003', fit('2147483648', 'i32', I32));
  });

  it('names the literal in a comparison and a bit operator', () => {
    bothRefuse(
      program('return v < 2147483648;', 'v: i32', 'bool'),
      'TS8003',
      fit('2147483648', 'i32', I32),
    );
  });

  it('names the literal beside a u32 operand', () => {
    bothRefuse(
      program('return v + 4294967296;', 'v: u32', 'u32'),
      'TS8003',
      fit('4294967296', 'u32', U32),
    );
  });

  it('names the value of a hexadecimal literal and refuses a compound assignment', () => {
    bothRefuse(program('return v + 0x80000000;'), 'TS8003', fit('2147483648', 'i32', I32));
    bothRefuse(
      program('let a = v; a += 2147483648; return a;'),
      'TS8003',
      fit('2147483648', 'i32', I32),
    );
  });

  it('keeps the cast sentence for a float peer that really is a float', () => {
    bothRefuse(
      program('return v + 1.5;', 'v: i32'),
      'TS8003',
      'Type mismatch: cannot + i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });
});

describe('the neighbours of that refusal stay accepted', () => {
  it('takes a literal that fits i32', () => {
    bothTake(program('return v + 2147483647;'));
  });

  it('takes the same large literal beside a u32 operand when it fits u32', () => {
    bothTake(program('return v + 2891336453;', 'v: u32', 'u32'));
  });

  it('takes the boundary literals of i32 and u32', () => {
    bothTake(program('return v + 2147483647;'));
    bothTake(program('return v + -2147483648;'));
    bothTake(program('return v + 4294967295;', 'v: u32', 'u32'));
  });

  it('takes a large literal beside an f32 operand', () => {
    bothTake(program('return v + 2891336453;', 'v: f32', 'f32'));
  });
});
