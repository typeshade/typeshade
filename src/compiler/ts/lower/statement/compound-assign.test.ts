// Verifies: Rule 5.1, Rule 12.6 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../../testing/both-halves.js';

const program = (type: string, body: string): string => `"use typeshade";
interface P { x: f32; }
interface O { v: ${type}; }
declare const p: uniform<P>;
declare const o: storage<O, "read_write">;
@compute([1]) export function k(): void { let a: ${type} = ${type}(p.x); ${body} o.v = a; }
`;

const ARITHMETIC = ['+', '-', '*', '/', '%'] as const;
const BITWISE = ['|', '&', '^'] as const;
const PAST_I32 = ['4294967295', '4294967296', '2147483648', '-2147483649'] as const;
const PAST_U32 = ['4294967296', '-1', '-2147483649'] as const;
const BITWISE_PAST: readonly (readonly [string, string, string])[] = [
  ...BITWISE.flatMap((op) => PAST_I32.map((lit) => ['i32', op, lit] as const)),
  ...BITWISE.flatMap((op) => PAST_U32.map((lit) => ['u32', op, lit] as const)),
];

const reading = (type: string, body: string): readonly string[] => {
  const halves = bothHalves(program(type, body));
  expect(halves.editor).toEqual(halves.compiler);
  return halves.compiler;
};

const RANGE_PAST_I32 = ['4294967295', '4294967296', '2147483648'] as const;
const rangeSentence = (lit: string, type: string): string =>
  `The value has to fit: ${lit} is outside ${type}, which holds ` +
  `${type === 'i32' ? '-2147483648 to 2147483647' : '0 to 4294967295'} (§13).`;

describe('a compound assignment of a literal that the target cannot hold', () => {
  it.each(ARITHMETIC.flatMap((op) => PAST_I32.map((lit) => [op, lit] as const)))(
    'i32 %s= %s and a = a op literal both refuse with TS8003 in both halves',
    (op, lit) => {
      const compound = reading('i32', `a ${op}= ${lit};`);
      const plain = reading('i32', `a = a ${op} ${lit};`);
      expect(compound).toHaveLength(1);
      expect(compound[0]!.startsWith('typeshade TS8003: ')).toBe(true);
      expect(plain).toHaveLength(1);
      expect(plain[0]!.startsWith('typeshade TS8003: ')).toBe(true);
    },
  );

  it.each(ARITHMETIC.map((op) => [op, '4294967296'] as const))(
    'u32 %s= %s and a = a op literal both refuse with TS8003 in both halves',
    (op, lit) => {
      const compound = reading('u32', `a ${op}= ${lit};`);
      const plain = reading('u32', `a = a ${op} ${lit};`);
      expect(compound).toHaveLength(1);
      expect(compound[0]!.startsWith('typeshade TS8003: ')).toBe(true);
      expect(plain).toHaveLength(1);
      expect(plain[0]!.startsWith('typeshade TS8003: ')).toBe(true);
    },
  );

  it.each(ARITHMETIC.flatMap((op) => RANGE_PAST_I32.map((lit) => [op, lit] as const)))(
    'i32 %s= %s names the range',
    (op, lit) => {
      bothRefuse(program('i32', `a ${op}= ${lit};`), 'TS8003', rangeSentence(lit, 'i32'));
    },
  );

  it.each(ARITHMETIC)('u32 %s= 4294967296 names the range', (op) => {
    bothRefuse(
      program('u32', `a ${op}= 4294967296;`),
      'TS8003',
      rangeSentence('4294967296', 'u32'),
    );
  });

  it.each(BITWISE_PAST)(
    '%s %s= %s is refused with TS8003 in both halves, as a = a op literal is',
    (type, op, lit) => {
      const compound = reading(type, `a ${op}= ${lit};`);
      const plain = reading(type, `a = a ${op} ${lit};`);
      expect(compound).toHaveLength(1);
      expect(compound[0]!.startsWith('typeshade TS8003: ')).toBe(true);
      expect(plain[0]!.startsWith('typeshade TS8003: ')).toBe(true);
    },
  );

  it('names the range for a bitwise form', () => {
    bothRefuse(
      program('i32', 'a |= 4294967295;'),
      'TS8003',
      'The value has to fit: 4294967295 is outside i32, which holds -2147483648 to 2147483647 (§13).',
    );
    bothRefuse(
      program('u32', 'a |= 4294967296;'),
      'TS8003',
      'The value has to fit: 4294967296 is outside u32, which holds 0 to 4294967295 (§13).',
    );
  });

  it('names the mismatch for a float-written literal', () => {
    bothRefuse(
      program('i32', 'a += 1.5;'),
      'TS8003',
      'Type mismatch: cannot += i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });
});
