import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE = `"use typeshade";
declare const gain: uniform<f32>;
export function kernel(seed: vec2): f32 {
  const ones = fill<f32, 4>(1);
  const doubled = zip(ones, ones, (a: f32, b: f32) => a + b);
  const copy = structuredClone(doubled);
  return mod(random(seed), 0.5) + copy[0] + gain;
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

describe('the hover and signature help of a call of an extension', () => {
  it('shows the parameter and result texts of zip', () => {
    expect(tagLines(halves.hover('zip(ones'))).toEqual([
      '*@param* `xs` — The array whose elements `f` takes as its first argument.',
      '*@param* `ys` — The array whose elements `f` takes as its second argument. It has the length of `xs`.',
      '*@param* `f` — The function to call for each index, with the element of `xs` and the element of `ys`. It may read the variables around it.',
      '*@returns* — A new `array<R, N>`. Element `i` is `f(xs[i], ys[i])`.',
    ]);
  });

  it('shows the texts of fill', () => {
    expect(tagLines(halves.hover('fill<f32'))).toEqual([
      '*@param* `value` — The value that every element of the array holds.',
      '*@returns* — A new `array<T, N>` whose `N` elements all hold `value`.',
    ]);
  });

  it('shows the texts of random', () => {
    expect(tagLines(halves.hover('random(seed'))).toEqual([
      '*@param* `seed` — The seed to hash: an `f32`, a `vec2` or a `vec3`.',
      '*@returns* — An `f32` in the range [0, 1], hashed from `seed`.',
    ]);
  });

  it('gives signature help the text of the parameter at the cursor', () => {
    const help = helpAt('mod(random(seed), ');
    const item = help?.signatures[help.activeSignature ?? 0];
    expect(item?.label).toBe('mod(a: f32, b: f32): f32');
    expect(help?.activeParameter).toBe(1);
    expect(item?.parameters.map((p) => p.documentation)).toEqual([
      'The dividend.',
      'The divisor. The result takes its sign.',
    ]);
  });
});
