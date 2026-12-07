import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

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

describe('a compound assignment of a literal that the target cannot hold', () => {
  it.each(ARITHMETIC.flatMap((op) => PAST_I32.map((lit) => [op, lit] as const)))(
    'i32 %s= %s is refused in the front end, as a = a op literal is',
    (op, lit) => {
      const compound = reading('i32', `a ${op}= ${lit};`);
      const plain = reading('i32', `a = a ${op} ${lit};`);
      expect(compound).toHaveLength(1);
      expect(compound[0]!.startsWith('typeshade TS8003: ')).toBe(true);
      expect(compound[0]!.replace(`${op}=`, op)).toBe(plain[0]);
    },
  );

  it.each(ARITHMETIC.map((op) => [op, '4294967296'] as const))(
    'u32 %s= %s is refused in the front end, as a = a op literal is',
    (op, lit) => {
      const compound = reading('u32', `a ${op}= ${lit};`);
      const plain = reading('u32', `a = a ${op} ${lit};`);
      expect(compound).toHaveLength(1);
      expect(compound[0]!.replace(`${op}=`, op)).toBe(plain[0]);
    },
  );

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

  it('names the mismatch for an arithmetic form', () => {
    bothRefuse(
      program('i32', 'a += 4294967295;'),
      'TS8003',
      'Type mismatch: cannot += i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });
});

describe('a compound assignment of a literal that the target holds', () => {
  it.each([
    ['i32', '+', '2147483647'],
    ['i32', '*', '2147483647'],
    ['i32', '|', '2147483647'],
    ['i32', '&', '-1'],
    ['u32', '+', '4294967295'],
    ['u32', '|', '4294967295'],
    ['u32', '^', '2147483648'],
  ] as const)('%s %s= %s is taken and emits the literal', (type, op, lit) => {
    const { wgsl } = bothTake(program(type, `a ${op}= ${lit};`)).result;
    const suffix = type === 'u32' ? 'u' : '';
    expect(wgsl).toContain(`a ${op}= ${lit}${suffix};`);
  });
});
