// Verifies: Rule 5.4, Rule 5.1, Rule 12.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { wgslAt } from '../../../testing/direct-form.js';

const program = (body: string, params = 'v: i32', result = 'i32'): string =>
  `"use typeshade";\nexport function f(${params}): ${result} { ${body} }`;

const fit = (value: string, type: string, range: string): string =>
  `The value has to fit: ${value} is outside ${type}, which holds ${range} (§13).`;
const I32 = '-2147483648 to 2147483647';
const U32 = '0 to 4294967295';

const cond = (body: string, params = 'v: i32, c: boolean', result = 'i32'): string =>
  program(body, params, result);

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

describe('a compound bit assignment from a conditional that does not fit', () => {
  it('names the literal for each compound bit operator', () => {
    for (const op of ['&=', '|=', '^=']) {
      bothRefuse(
        cond(`let a = v; a ${op} c ? 3000000000 : 1; return a;`),
        'TS8003',
        fit('3000000000', 'i32', I32),
      );
    }
  });

  it('names the literal of the other arm, and for a u32 target', () => {
    bothRefuse(
      cond('let a = v; a &= c ? 1 : 3000000000; return a;'),
      'TS8003',
      fit('3000000000', 'i32', I32),
    );
    bothRefuse(
      cond('let a = v; a |= c ? -1 : 1; return a;', 'v: u32, c: boolean', 'u32'),
      'TS8003',
      fit('-1', 'u32', U32),
    );
  });

  it('keeps the sentence of main for a conditional shift amount past u32 or negative', () => {
    for (const op of ['<<=', '>>=']) {
      for (const arm of ['4294967296', '-1']) {
        bothRefuse(
          cond(`let a = v; a ${op} c ? ${arm} : 1; return a;`),
          'TS8003',
          `Bitwise "${op}" needs an i32 or u32 shift amount, got f32.`,
        );
      }
    }
  });

  it('takes arms that fit', () => {
    for (const op of ['&=', '|=', '^=', '<<=', '>>=']) {
      bothTake(cond(`let a = v; a ${op} c ? 3 : 1; return a;`));
    }
    bothTake(cond('let a = v; a <<= c ? 3000000000 : 1; return a;'));
    bothTake(cond('let a = v; a &= c ? 3000000000 : 1; return a;', 'v: u32, c: boolean', 'u32'));
  });
});

describe('a shift amount under unary ~', () => {
  it('keeps the unary sentence of main when the literal does not fit', () => {
    const unary = 'Unary "~" requires an i32 or u32 operand, got f32.';
    for (const amount of ['~4294967296', '~~4294967296']) {
      bothRefuse(program(`return v << ${amount};`), 'TS8003', unary);
      bothRefuse(program(`return v >> ${amount};`), 'TS8003', unary);
      bothRefuse(program(`let a = v; a <<= ${amount}; return a;`), 'TS8003', unary);
    }
  });

  it('takes the shift amounts that main takes', () => {
    bothTake(program('return v << 4294967296;'));
    expect(wgslAt(bothTake(program('return v << ~5;')), 'O0')).toContain('(v << 26u)');
  });

  it('takes a conditional shift amount as main does', () => {
    bothTake(cond('return v << (c ? -1 : 1);'));
    bothRefuse(
      cond('return v << (c ? 4294967296 : 1);'),
      'TS8003',
      'Bitwise "<<" needs an i32 or u32 shift amount, got f32.',
    );
  });
});

describe('a nested unary ~ over a literal that does not fit', () => {
  it('keeps the unary sentence of main', () => {
    const unary = 'Unary "~" requires an i32 or u32 operand, got f32.';
    bothRefuse(program('return v & ~~4294967296;'), 'TS8003', unary);
    bothRefuse(program('return v & ~~4294967296;', 'v: u32', 'u32'), 'TS8003', unary);
  });

  it('takes the nested form that fits', () => {
    bothTake(program('return v & ~~5;'));
  });
});

describe('a kindless bit tree beside a typed peer reads its bits', () => {
  it('takes the bit trees of a written number only a u32 holds', () => {
    const same = (body: string, bits: string): void => {
      expect(wgslAt(bothTake(program(body)), 'O0')).toContain(bits);
    };
    same('return v & (0xFFFF0000 | 0);', '(v & -65536)');
    same('return v & (3000000000 | 0);', '(v & -1294967296)');
    same('return (3000000000 | 0) | v;', '(-1294967296 | v)');
    same('return v & (0xFFFFFFFF ^ 0);', '(v & -1)');
  });

  const cast = (a: string, b: string, one: string, other: string): string =>
    `Type mismatch: cannot bitwise ${a} and ${b} — WGSL has no implicit integer conversion. ` +
    `Cast one side: ${one}(…) or ${other}(…), e.g. a + ${one}(b).`;

  it('keeps the cast sentence of main for a u32 peer and a bit tree of a negative value', () => {
    const u = 'v: u32';
    bothRefuse(program('return v & ~5;', u, 'u32'), 'TS8003', cast('u32', 'i32', 'u32', 'i32'));
    bothRefuse(program('return ~5 & v;', u, 'u32'), 'TS8003', cast('i32', 'u32', 'i32', 'u32'));
    bothRefuse(
      program('return v & (~5 | 1);', u, 'u32'),
      'TS8003',
      cast('u32', 'i32', 'u32', 'i32'),
    );
  });

  it('names the folded value of an arithmetic fold beside a u32 peer', () => {
    bothRefuse(program('return v & (0 - 6);', 'v: u32', 'u32'), 'TS8003', fit('-6', 'u32', U32));
  });
});

describe('an out-of-range literal under unary ~', () => {
  it('names the range of the typed peer', () => {
    bothRefuse(program('return v & ~4294967296;'), 'TS8003', fit('4294967296', 'i32', I32));
    bothRefuse(program('return ~4294967296 | v;'), 'TS8003', fit('4294967296', 'i32', I32));
    bothRefuse(
      program('return v ^ ~4294967296;', 'v: u32', 'u32'),
      'TS8003',
      fit('4294967296', 'u32', U32),
    );
    bothRefuse(program('return v & ~-2147483649;'), 'TS8003', fit('-2147483649', 'i32', I32));
    bothRefuse(
      program('return v & ~-2147483649;', 'v: u32', 'u32'),
      'TS8003',
      fit('-2147483649', 'u32', U32),
    );
  });

  it('names the kindless range where no operand is typed', () => {
    bothRefuse(program('return ~4294967296;'), 'TS8003', fit('4294967296', 'u32', U32));
    bothRefuse(program('return ~-2147483649;'), 'TS8003', fit('-2147483649', 'i32', I32));
  });

  it('takes the neighbours that fit', () => {
    bothTake(program('return ~5;'));
    bothTake(program('return v & ~0xFF;'));
    bothTake(program('return v | ~5;'));
    bothTake(program('return ~3000000000;', 'v: i32', 'u32'));
    bothTake(program('return v & ~4294967295;', 'v: u32', 'u32'));
  });
});

describe('a folded bit operand that does not fit its typed peer', () => {
  it('names the folded value beside an i32 operand', () => {
    for (const fold of ['1 + 2147483648', '2147483649 - 0', '2 * 1073741824 + 1']) {
      bothRefuse(program(`return v & (${fold});`), 'TS8003', fit('2147483649', 'i32', I32));
    }
    bothRefuse(program('return (1 + 2147483648) | v;'), 'TS8003', fit('2147483649', 'i32', I32));
    bothRefuse(program('return v ^ (1 + 2147483648);'), 'TS8003', fit('2147483649', 'i32', I32));
  });

  it('names the folded value beside a u32 operand', () => {
    bothRefuse(
      program('return v & (1 + 4294967295);', 'v: u32', 'u32'),
      'TS8003',
      fit('4294967296', 'u32', U32),
    );
    bothRefuse(program('return v & (1 - 5);', 'v: u32', 'u32'), 'TS8003', fit('-4', 'u32', U32));
  });

  it('keeps the range sentence of the arithmetic operators', () => {
    bothRefuse(program('return v + (1 + 2147483648);'), 'TS8003', fit('2147483649', 'i32', I32));
    bothRefuse(program('return v - (1 + 2147483648);'), 'TS8003', fit('2147483649', 'i32', I32));
    bothRefuse(program('return v * (2 * 2147483648);'), 'TS8003', fit('4294967296', 'i32', I32));
    bothRefuse(
      program('return v + (1 + 4294967295);', 'v: u32', 'u32'),
      'TS8003',
      fit('4294967296', 'u32', U32),
    );
    bothRefuse(
      program('return v * (2 * 4294967295);', 'v: u32', 'u32'),
      'TS8003',
      fit('8589934590', 'u32', U32),
    );
    bothRefuse(program('return v - (1 - 5);', 'v: u32', 'u32'), 'TS8003', fit('-4', 'u32', U32));
  });

  it('takes folds that fit', () => {
    bothTake(program('return v & (1 + 2);'));
    bothTake(program('return v & (1 + 2147483646);'));
    bothTake(program('return v + (1 + 2147483646);'));
  });
});
