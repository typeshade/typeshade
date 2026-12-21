import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (declaration: string): string =>
  `"use typeshade";
${declaration}
@compute([64, 1, 1])
export function cs(): void {
  const x = WG;
}
`;

const outside = (type: 'u32' | 'i32', lo: number, hi: number): string =>
  `override "WG" is ${type}; its default must be inside ${lo} to ${hi}.`;

describe('an integer override default is read in range by both halves', () => {
  it.each([
    ['u32', '1e40'],
    ['u32', '4294967296'],
  ] as const)('refuses override<%s> = %s with TS8014', (type, literal) => {
    bothRefuse(
      program(`const WG: override<${type}> = ${literal};`),
      'TS8014',
      outside(type, 0, 4294967295),
    );
  });

  it.each([
    ['i32', '2147483648'],
    ['i32', '-2147483649'],
    ['i32', '-1e40'],
  ] as const)('refuses override<%s> = %s with TS8014', (type, literal) => {
    bothRefuse(
      program(`const WG: override<${type}> = ${literal};`),
      'TS8014',
      outside(type, -2147483648, 2147483647),
    );
  });

  it('keeps the refusals of a negative or fractional default', () => {
    bothRefuse(
      program('const WG: override<u32> = -1;'),
      'TS8014',
      'override "WG" is u32; its default cannot be negative.',
    );
    bothRefuse(
      program('const WG: override<u32> = 0.5;'),
      'TS8014',
      'override "WG" is u32; its default must be a whole number.',
    );
  });

  it.each([
    'const WG: override<u32> = 0;',
    'const WG: override<u32> = 4294967295;',
    'const WG: override<i32> = 2147483647;',
    'const WG: override<i32> = -2147483648;',
    'const WG: override<i32> = -1;',
    'const WG: override<f32> = 1.5;',
  ])('takes %s', (declaration) => {
    bothTake(program(declaration));
  });
});

describe('an f32 override default is read in range by both halves', () => {
  it.each(['1e40', '-1e40', '3.5e38', '1e999'])(
    'refuses override<f32> = %s with TS8014',
    (literal) => {
      bothRefuse(
        program(`const WG: override<f32> = ${literal};`),
        'TS8014',
        'override "WG" is f32; its default must be inside the range of f32.',
      );
    },
  );

  it.each(['3.4e38', '-3.4e38', '3.4028234663852886e38', '1.5', '-1.5', '0'])(
    'takes override<f32> = %s',
    (literal) => {
      bothTake(program(`const WG: override<f32> = ${literal};`));
    },
  );

  it('refuses an expression default as not a literal', () => {
    bothRefuse(
      program('const WG: override<f32> = 1e20 * 1e20;'),
      'TS8014',
      'override "WG" default must be a literal; the declaration each backend emits carries it.',
    );
  });
});
