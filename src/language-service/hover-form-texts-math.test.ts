import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE = `"use typeshade";
export function f(a: f32, b: f32): f32 {
  return Math.pow(a, b) + Math.hypot(a, b, 1.) + Math.atan(a, b) + Math.sin(a);
}
`;

const halves = bothTake(SOURCE);
const service = createTypeshadeLanguageService();
service.openDocument('a.shade.ts', SOURCE);

const tagLines = (hover: string | undefined): string[] =>
  (hover ?? '').split('\n\n').filter((section) => /^\*@(param|returns)\*/.test(section));

const helpAt = (needle: string) =>
  service.getSignatureHelp(
    'a.shade.ts',
    service.positionAt('a.shade.ts', SOURCE.indexOf(needle) + needle.length),
  );

describe('the hover and signature help of a call of a Math member', () => {
  it('shows the parameter and result texts of Math.pow', () => {
    expect(tagLines(halves.hover('pow(a'))).toEqual([
      '*@param* `base` — The base. An `f32` or `f64` scalar. A negative base gives an indeterminate result unless the exponent is a constant integer. WGSL names it `e1`.',
      '*@param* `exponent` — The exponent. An `f32` or `f64` scalar. WGSL names it `e2`.',
      '*@returns* — `base` raised to the power `exponent`. It is an `f64` when an argument is one, and an `f32` otherwise.',
    ]);
  });

  it('shows the texts of Math.sin, which keeps the name x of ECMAScript', () => {
    expect(tagLines(halves.hover('sin(a'))).toEqual([
      '*@param* `x` — An angle in radians. An `f32` or `f64` scalar. WGSL names it `e`.',
      '*@returns* — The sine of `x`, from -1 to 1. Its type is the type of `x`.',
    ]);
  });

  it('shows the texts of the two-argument form of Math.atan', () => {
    expect(tagLines(halves.hover('atan(a'))).toEqual([
      '*@param* `y` — The y coordinate of the point. An `f32` or `f64` scalar.',
      '*@param* `x` — The x coordinate of the point. An `f32` or `f64` scalar.',
      '*@returns* — The angle in radians from the positive x-axis to the point (`x`, `y`), from -π to π. It is an `f64` when an argument is one, and an `f32` otherwise.',
    ]);
  });

  it('gives signature help the text of the parameter at the cursor', () => {
    const help = helpAt('Math.hypot(a, b, ');
    const item = help?.signatures[help.activeSignature ?? 0];
    expect(item?.label).toBe('hypot(a: f32, b: f32, c: f32): f32');
    expect(help?.activeParameter).toBe(2);
    expect(item?.parameters.map((p) => p.documentation)).toEqual([
      'The first component of the vector. An `f32` or `f64` scalar.',
      'The second component of the vector. An `f32` or `f64` scalar.',
      'The third component of the vector. An `f32` or `f64` scalar. Leave it out for a vector of two.',
    ]);
  });
});
