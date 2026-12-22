import { fn, Let, vec2fT } from '../../ir/index.js';
import { df64_quickTwoSum, df64_twoProdInRange } from './arithmetic.js';
import type { Pair, Word } from './pair.js';

export const df64_plusSmallProduct = fn(
  'df64_plusSmallProduct',
  { c: vec2fT, a: vec2fT, b: vec2fT },
  ({ c, a, b }) => {
    const product = Let(df64_twoProdInRange({ a: a.x, b: b.x }));
    const low = Let(product.y.add(a.x.mul(b.y).add(a.y.mul(b.x))));
    const sum = Let(df64_quickTwoSum({ a: c.x, b: product.x }));
    return df64_quickTwoSum({ a: sum.x, b: sum.y.add(c.y.add(low)) });
  },
);

export function powerSeries(x: Pair, pairs: readonly Pair[], words: readonly Word[]): Pair {
  const tail = words.reduceRight((sum, c) => c.add(x.x.mul(sum)));
  const last = Let(pairs.at(-1)!);
  let sum = Let(df64_quickTwoSum({ a: last.x, b: last.y.add(x.x.mul(tail)) }));
  for (let i = pairs.length - 2; i >= 0; i--)
    sum = Let(df64_plusSmallProduct({ c: pairs[i]!, a: x, b: sum }));
  return sum;
}

export const inverseFactorial = (n: number): number => (n < 2 ? 1 : inverseFactorial(n - 1) / n);
