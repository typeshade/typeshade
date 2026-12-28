import { describe, expect, it } from 'bun:test';
import { cos, f64T, fn, module, sin } from '../ir/index.js';
import { powersFrom, sampled } from '../testing/f64-forms/form.js';
import { emulatedRun } from '../testing/f64-forms/parity.js';
import { mulberry32 } from '../testing/random-ir.js';
import { HALF_PI_WORDS, TWO_OVER_PI_BITS } from './df64-lib/argument-reduction.js';
import { splitF64 } from './df64-lib.js';

const WAVES = ['sin', 'cos'] as const;
const source = module({
  funcs: [fn('sin', { a: f64T }, (p) => sin(p.a)), fn('cos', { a: f64T }, (p) => cos(p.a))],
});

const asPair = (x: number): number => {
  const [high, low] = splitF64(x);
  return high + low;
};

const arguments_ = {
  'each exponent from 2^-20 to 2^126': (() => {
    const random = mulberry32(5);
    return Array.from({ length: 147 }, (_, i) => i - 20).flatMap((e) =>
      Array.from({ length: 4 }, () => sampled(f64T, powersFrom(e, e), random) as number),
    );
  })(),
  'next to multiples of pi / 2': [1, 2, 3, 4, 5, 6, 7, 100, 651, 652, 65536, 2 ** 20 + 1].flatMap(
    (k) => [0, 1e-9, -1e-9, 2 ** -30].map((d) => asPair((k * Math.PI) / 2 + d)),
  ),
  'where the quotient by 2 pi is a tie of f32 (X-GIS #922)': Array.from({ length: 100 }, (_, k) =>
    asPair((2 ** 22 + k * 10000 + 0.35) * 2 * Math.PI),
  ),
  'at the edges of the two reductions and of the range': [
    0,
    1023.9999,
    1024,
    1024.0001,
    1e8 + 0.5,
    2 ** 126,
    2 ** 127,
    3e38,
  ].map(asPair),
};

describe.each(['float', 'integer'] as const)('df64 sin and cos, %s flavour', (flavor) => {
  const run = emulatedRun(source, flavor);

  it.each(Object.entries(arguments_))(
    'are within 2^-45 of Math and inside [-1, 1] at %s',
    (_what, values) => {
      const misses = values
        .flatMap((x) => [x, -x])
        .flatMap((x) =>
          WAVES.map((name) => ({ name, x, got: run(name, x)[0]! })).filter(
            ({ name, x, got }) =>
              !(Math.abs(got - Math[name](x)) <= 2 ** -45 && Math.abs(got) <= 1),
          ),
        );
      expect(misses).toEqual([]);
    },
  );

  it('are exact at 0', () => {
    expect([run('sin', 0), run('cos', 0)]).toEqual([[0], [1]]);
  });
});

const PRECISION = 320n;
const arctanOfInverse = (n: bigint): bigint => {
  let power = (1n << PRECISION) / n;
  let sum = power;
  for (let k = 3n, sign = -1n; power > 0n; k += 2n, sign = -sign) {
    power /= n * n;
    sum += (sign * power) / k;
  }
  return sum;
};
const PI = 16n * arctanOfInverse(5n) - 4n * arctanOfInverse(239n);

describe('the constants of the reduction', () => {
  it('are the first 224 bits of 2 / pi', () => {
    const bits = (2n << (PRECISION + 224n)) / PI;
    const words = TWO_OVER_PI_BITS.map((_, i) =>
      Number((bits >> BigInt(32 * (6 - i))) & 0xffffffffn),
    );
    expect(TWO_OVER_PI_BITS.map(Number)).toEqual(words);
  });

  it('give pi / 2 to 2^-70 as four f32 words', () => {
    expect(HALF_PI_WORDS.map(Math.fround)).toEqual([...HALF_PI_WORDS]);
    const sum = HALF_PI_WORDS.reduce((s, w) => s + BigInt(w * 2 ** 200), 0n);
    const error = sum - ((PI / 2n) >> (PRECISION - 200n));
    expect(error < 0n ? -error : error).toBeLessThan(1n << 130n);
  });
});
