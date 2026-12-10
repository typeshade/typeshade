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

describe('a bit operator beside an integer peer that does not fit', () => {
  it('names the literal beside an i32 operand, on either side', () => {
    bothRefuse(program('return v & 2147483648;'), 'TS8003', fit('2147483648', 'i32', I32));
    bothRefuse(program('return 2147483648 & v;'), 'TS8003', fit('2147483648', 'i32', I32));
    bothRefuse(program('return v | 4294967296;'), 'TS8003', fit('4294967296', 'i32', I32));
  });

  it('names the literal beside a u32 operand', () => {
    bothRefuse(
      program('return v ^ 4294967296;', 'v: u32', 'u32'),
      'TS8003',
      fit('4294967296', 'u32', U32),
    );
    bothRefuse(program('return v & -1;', 'v: u32', 'u32'), 'TS8003', fit('-1', 'u32', U32));
  });

  it('names the value of a hexadecimal literal and refuses a compound assignment', () => {
    bothRefuse(program('return v & 0xFFFFFFFF;'), 'TS8003', fit('4294967295', 'i32', I32));
    bothRefuse(
      program('let a = v; a &= 2147483648; return a;'),
      'TS8003',
      fit('2147483648', 'i32', I32),
    );
  });

  it('keeps the float sentence for an operand that really is a float', () => {
    const float =
      'Bitwise "&" needs i32 or u32 operands, got f32. Convert first, e.g. u32(a) & u32(b), or reinterpret the bits with bitcast<u32>(a).';
    bothRefuse(program('return v & 1.5;'), 'TS8003', float);
    bothRefuse(program('return v & 1;', 'v: f32', 'f32'), 'TS8003', float);
  });

  it('takes a literal that fits', () => {
    bothTake(program('return v & 2147483647;'));
    bothTake(program('return v & 4294967295;', 'v: u32', 'u32'));
  });
});

describe('a conditional beside an integer peer that does not fit', () => {
  const cond = (body: string, params = 'v: i32, c: boolean', result = 'i32'): string =>
    program(body, params, result);

  it('names the literal of an arm that meets a typed arm', () => {
    bothRefuse(cond('return c ? 3000000000 : v;'), 'TS8003', fit('3000000000', 'i32', I32));
    bothRefuse(cond('return c ? v : 3000000000;'), 'TS8003', fit('3000000000', 'i32', I32));
    bothRefuse(
      cond('return c ? -1 : v;', 'v: u32, c: boolean', 'u32'),
      'TS8003',
      fit('-1', 'u32', U32),
    );
  });

  it('names the literal of an arm that meets a typed constant', () => {
    bothRefuse(
      cond('const a = c ? 3000000000 : v; return a;'),
      'TS8003',
      fit('3000000000', 'i32', I32),
    );
  });

  it('names the literal of a compound assignment from a conditional', () => {
    bothRefuse(
      cond('let a = v; a += c ? 3000000000 : 1; return a;'),
      'TS8003',
      fit('3000000000', 'i32', I32),
    );
  });

  it('keeps the arm sentence for arms that are not integers', () => {
    bothRefuse(cond('return c ? 1.5 : v;'), 'TS8003', 'Ternary arm type mismatch: f32 vs i32.');
  });

  it('takes arms that fit', () => {
    bothTake(cond('return c ? 2147483647 : v;'));
    bothTake(cond('return c ? 3000000000 : v;', 'v: u32, c: boolean', 'u32'));
  });
});
