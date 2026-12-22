import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../oracle.js';
import { splitF64 } from '../df64-lib.js';
import { fp64Lower } from '../../passes/fp64-lower.js';

const BODIES: Readonly<Record<string, readonly [body: string, expected: number]>> = {
  product: ['f64(1e38) * f64(x)', Infinity],
  square: ['f64(x * 1e30) * f64(x * 1e30)', Infinity],
  sum: ['f64(x * 7.5e37) + f64(x * 7.5e37)', Infinity],
  difference: ['f64(x * -7.5e37) - f64(x * 7.5e37)', -Infinity],
  quotient: ['f64(1e38) / f64(x * 2.5e-11)', Infinity],
  by_zero: ['f64(x) / f64(x - x)', Infinity],
  negative_by_zero: ['f64(-x) / f64(x - x)', -Infinity],
  zero_by_zero: ['f64(x - x) / f64(x - x)', NaN],
  vector_sum: ['(vec2f64(f64(x), f64(x * 7.5e37)) + vec2f64(f64(x), f64(x * 7.5e37))).y', Infinity],
  vector_sum_beside: ['(vec2f64(f64(x), f64(x * 7.5e37)) + vec2f64(f64(x), f64(x * 7.5e37))).x', 8],
  vector_product: [
    '(vec3f64(f64(1e38), f64(x), f64(x)) * vec3f64(f64(x), f64(x), f64(x))).x',
    Infinity,
  ],
  vector_product_beside: [
    '(vec3f64(f64(1e38), f64(x), f64(x)) * vec3f64(f64(x), f64(x), f64(x))).z',
    16,
  ],
  vector_quotient: ['(vec2f64(f64(1e38), f64(x)) / vec2f64(f64(x * 2.5e-11), f64(x))).x', Infinity],
  vector_quotient_beside: ['(vec2f64(f64(1e38), f64(x)) / vec2f64(f64(x * 2.5e-11), f64(x))).y', 1],
  longest: ['length(vec2f64(f64(x * 7.5e37), f64(x * 7.5e37)))', Infinity],
};

const ON_AN_INFINITY: Readonly<Record<string, readonly [body: string, expected: number]>> = {
  under_infinity: ['f64(x) / (f64(1e38) * f64(x))', 0],
  infinity_under_finite: ['(f64(1e38) * f64(x)) / f64(x)', Infinity],
  infinity_under_negative: ['(f64(1e38) * f64(x)) / f64(-x)', -Infinity],
  infinity_under_infinity: ['(f64(1e38) * f64(x)) / (f64(1e38) * f64(x))', NaN],
  floored: ['floor(f64(1e38) * f64(x))', Infinity],
  rounded: ['round(f64(-1e38) * f64(x))', -Infinity],
  root: ['sqrt(f64(1e38) * f64(x))', Infinity],
  then_finite: ['f64(1e38) * f64(x) + f64(x)', Infinity],
  mixed: ['mix(f64(x), f64(1e38) * f64(x), 0.5)', Infinity],
  no_value: ['f64(1e38) * f64(x) - f64(1e38) * f64(x)', NaN],
  times_zero: ['f64(1e38) * f64(x) * f64(x - x)', NaN],
  in_a_dot: ['dot(vec2f64(f64(1e38) * f64(x), f64(x)), vec2f64(f64(x), f64(x)))', Infinity],
};

const SOURCE = `"use typeshade";
${Object.entries({ ...BODIES, ...ON_AN_INFINITY })
  .map(([name, [body]]) => `export function ${name}(x: f32): f32 { return f32(${body}); }`)
  .join('\n')}
`;

describe('an f64 result past the largest f32 is the infinity that TypeScript gives (Rule 4.4)', () => {
  const { module } = bothTake(SOURCE).result;
  const engines = {
    'the oracle': compileModule(module),
    'the float flavour': compileModule(fp64Lower(module), { precision: 'f32' }),
    'the integer flavour': compileModule(fp64Lower(module, { flavor: 'integer' }), {
      precision: 'f32',
    }),
  };
  for (const [engine, { fns }] of Object.entries(engines))
    it.each(Object.entries(BODIES))(`${engine}: %s`, (name, [, expected]) => {
      expect(Math.fround(fns[name]!(4) as number)).toBe(expected);
    });

  for (const flavor of ['the float flavour', 'the integer flavour'] as const)
    it.each(Object.entries(ON_AN_INFINITY))(
      `${flavor} goes on from an infinity: %s`,
      (name, [, expected]) => {
        expect(engines[flavor].fns[name]!(4)).toBe(expected);
      },
    );
});

describe('a quotient next to the largest f32', () => {
  const quotients = `"use typeshade";
export function quotient(ah: f32, al: f32, bh: f32, bl: f32): f32 {
  return f32((f64(ah) + f64(al)) / (f64(bh) + f64(bl)));
}
export function lane(ah: f32, al: f32, bh: f32, bl: f32): f32 {
  const a = vec2f64(f64(1.), f64(ah) + f64(al));
  return f32((a / vec2f64(f64(1.), f64(bh) + f64(bl))).y);
}
`;
  const { module } = bothTake(quotients).result;
  const LARGEST = 2 ** 128 - 2 ** 104;
  const ulp = 2 ** 104;

  it.each(['float', 'integer'] as const)(
    '%s: stays finite where the exact one narrows to a finite f32, and is infinite past it',
    (flavor) => {
      const { fns } = compileModule(fp64Lower(module, { flavor }), { precision: 'f32' });
      const seen = { finite: 0, infinite: 0 };
      for (let i = 0; i < 600; i++) {
        const divisor = (1 + ((i * 0.6180339887498949) % 1)) * 2 ** ((i % 57) - 58);
        const wanted = LARGEST + ((i % 25) / 4 - 4.1) * ulp;
        const [ah, al] = splitF64(wanted * divisor);
        const [bh, bl] = splitF64(i % 2 === 0 ? divisor : -divisor);
        const exact = Math.fround((ah + al) / (bh + bl));
        seen[Number.isFinite(exact) ? 'finite' : 'infinite']++;
        for (const name of ['quotient', 'lane'])
          expect(Math.fround(fns[name]!(ah, al, bh, bl) as number), `${name} ${ah} ${bh}`).toBe(
            exact,
          );
      }
      expect(Math.min(seen.finite, seen.infinite)).toBeGreaterThan(50);
    },
  );
});

describe('a sum and a product next to the largest f32', () => {
  const PAIR = '(ah: f32, al: f32, bh: f32, bl: f32): f32';
  const [A, B] = ['(f64(ah) + f64(al))', '(f64(bh) + f64(bl))'];
  const one = 'f64(1.)';
  const { module } = bothTake(`"use typeshade";
export function sum${PAIR} { return f32(${A} + ${B}); }
export function product${PAIR} { return f32(${A} * ${B}); }
export function square${PAIR} { const a = ${A}; return f32(a * a); }
export function sum_lane${PAIR} { return f32((vec2f64(${one}, ${A}) + vec2f64(${one}, ${B})).y); }
export function product_lane${PAIR} { return f32((vec2f64(${one}, ${A}) * vec2f64(${one}, ${B})).y); }
`).result;
  const LARGEST = 2 ** 128 - 2 ** 104;
  const ulp = 2 ** 104;
  const fraction = (i: number): number => (i * 0.6180339887498949) % 1;
  const operandsOf: Record<string, (wanted: number, i: number) => readonly [number, number]> = {
    sum: (wanted, i) => [wanted * (1 - fraction(i)), wanted * fraction(i)],
    product: (wanted, i) => {
      const b = (1 + fraction(i)) * 2 ** (i % 100);
      return [wanted / b, b];
    },
    square: (wanted) => [Math.sqrt(wanted), Math.sqrt(wanted)],
  };

  it.each(['float', 'integer'] as const)(
    '%s: infinite past the range, and finite more than one step under it',
    (flavor) => {
      const { fns } = compileModule(fp64Lower(module, { flavor }), { precision: 'f32' });
      const seen = { finite: 0, infinite: 0 };
      for (const name of Object.keys(fns).filter((n) => /^(sum|product|square)/.test(n))) {
        const kind = name.replace('_lane', '');
        for (let i = 0; i < 600; i++) {
          const steps = (i % 33) / 4 - 4.1;
          const [a, b] = operandsOf[kind]!(LARGEST + steps * ulp, i).map(splitF64);
          const [x, y] = [a![0] + a![1], b![0] + b![1]];
          const exact = Math.fround(kind === 'sum' ? x + y : x * y);
          const got = Math.fround(fns[name]!(...a!, ...b!) as number);
          if (steps > -1.2 && steps < 0.6 && got === Infinity) continue;
          seen[Number.isFinite(exact) ? 'finite' : 'infinite']++;
          expect(got, `${name} at ${steps} steps, ${x} and ${y}`).toBe(exact);
        }
      }
      expect(Math.min(seen.finite, seen.infinite)).toBeGreaterThan(500);
    },
  );
});
