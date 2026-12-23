import { describe, expect, it } from 'bun:test';
import { SHADE_DTS } from '../../ambient.js';

const quoted = (head: string): string[] => {
  const at = SHADE_DTS.indexOf(`\ndeclare function ${head}`);
  if (at < 0) throw new Error(`SHADE_DTS declares no "${head}"`);
  const doc = SHADE_DTS.slice(SHADE_DTS.lastIndexOf('/**', at), at);
  return [...doc.matchAll(/`fn ([^`]*)`/g)].map((m) => m[1]!);
};

const LINEAR = 'mix(a: T, b: T, t: T) -> T';
const SCALAR_FACTOR = 'mix(a: T2, b: T2, t: T) -> T2';
const SELECT = 'select(falseValue: T, trueValue: T, cond: bool) -> T';

describe('the overloads that a declaration written by hand quotes', () => {
  it('quotes for mix of two vectors and a number the overload with a scalar factor only', () => {
    for (const v of ['vec2', 'vec3', 'vec4']) {
      expect(quoted(`mix(a: ${v}, b: ${v}, t: number)`)).toEqual([SCALAR_FACTOR]);
    }
  });

  it('quotes for mix of three values of one type the overload of one type only', () => {
    expect(quoted('mix<T extends Numeric>(')).toEqual([LINEAR]);
  });

  it('quotes for select of a composite the overload with one condition only', () => {
    expect(quoted('select<T>(')).toEqual([SELECT]);
  });
});
