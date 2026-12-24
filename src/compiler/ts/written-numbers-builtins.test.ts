// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { emitted, HEAD, valuesOf, written } from '../../testing/written-places.js';
import { isConstEvaluableMathFn, MATH_EXPAND_ALIAS, MATH_FN_ARITY } from './math-alias.js';

const r = Math.fround;
const tie = (x: number): number => {
  const low = Math.floor(x);
  const part = x - low;
  if (part !== 0.5) return part > 0.5 ? low + 1 : low;
  return low % 2 === 0 ? low : low + 1;
};
const fract = (x: number): number => x - Math.floor(x);
const clamp = (x: number, lo: number, hi: number): number => Math.min(Math.max(x, lo), hi);
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const SCALARS: readonly (readonly [string, number])[] = [
  ['floor(0.7 / 0.1)', Math.floor(0.7 / 0.1)],
  ['Math.floor(0.7 / 0.1)', Math.floor(0.7 / 0.1)],
  ['ceil(0.1 * 3. * 10.)', Math.ceil(0.1 * 3 * 10)],
  ['round(4.35 * 100.)', tie(4.35 * 100)],
  ['Math.round(2.5)', tie(2.5)],
  ['trunc(4.35 * 100.)', Math.trunc(4.35 * 100)],
  ['Math.trunc(-0.7 / 0.1)', Math.trunc(-0.7 / 0.1)],
  ['fract(4.35 * 100.)', fract(4.35 * 100)],
  ['abs(0.1 - 0.7)', Math.abs(0.1 - 0.7)],
  ['Math.sign(0.3 - 0.1 - 0.2)', Math.sign(0.3 - 0.1 - 0.2)],
  ['min(0.1 + 0.2, 0.3)', Math.min(0.1 + 0.2, 0.3)],
  ['max(0.1 * 3., 0.3)', Math.max(0.1 * 3, 0.3)],
  ['clamp(0.7 / 0.1, 0., 6.5)', clamp(0.7 / 0.1, 0, 6.5)],
  ['mix(0.1, 0.7, 0.3)', 0.1 + (0.7 - 0.1) * 0.3],
  ['step(0.3, 0.1 + 0.2)', 0.1 + 0.2 < 0.3 ? 0 : 1],
  ['smoothstep(0.1, 0.7, 0.3)', smooth(0.1, 0.7, 0.3)],
  ['saturate(4.35 * 0.1)', clamp(4.35 * 0.1, 0, 1)],
  ['degrees(1.1)', (1.1 * 180) / Math.PI],
  ['radians(4.35)', (4.35 * Math.PI) / 180],
  ['inverseSqrt(4.35)', 1 / Math.sqrt(4.35)],
  ['sqrt(4.35)', Math.sqrt(4.35)],
  ['Math.sqrt(0.01) * Math.sqrt(0.01)', Math.sqrt(0.01) * Math.sqrt(0.01)],
  ['exp2(0.1 * 3.)', 2 ** (0.1 * 3)],
  ['Math.exp(0.1 * 3.)', Math.exp(0.1 * 3)],
  ['Math.log(4.35)', Math.log(4.35)],
  ['Math.log2(4.35)', Math.log2(4.35)],
  ['Math.log10(4.35)', Math.log10(4.35)],
  ['Math.log10(1000.)', Math.log10(1000)],
  ['Math.log1p(1e-10)', Math.log1p(1e-10)],
  ['Math.expm1(1e-10)', Math.expm1(1e-10)],
  ['Math.cbrt(0.001) * 10.', Math.cbrt(0.001) * 10],
  ['floor(Math.cbrt(0.001) * 10.)', Math.floor(Math.cbrt(0.001) * 10)],
  ['Math.hypot(0.1, 0.7)', Math.hypot(0.1, 0.7)],
  ['Math.hypot(0.1, 0.2, 0.3)', Math.hypot(0.1, 0.2, 0.3)],
  ['Math.pow(1.1, 10.)', 1.1 ** 10],
  ['0.1 ** 2', 0.1 ** 2],
  ['(-2.) ** 2.', (-2) ** 2],
  ['1.5 % 0.01', 1.5 % 0.01],
  ['mod(1.5, 0.01)', 1.5 - 0.01 * Math.floor(1.5 / 0.01)],
  ['Math.sin(0.1 * 3.)', Math.sin(0.1 * 3)],
  ['Math.cos(0.1 * 3.)', Math.cos(0.1 * 3)],
  ['Math.tan(0.1 * 3.)', Math.tan(0.1 * 3)],
  ['Math.asin(0.1 * 3.)', Math.asin(0.1 * 3)],
  ['Math.acos(0.1 * 3.)', Math.acos(0.1 * 3)],
  ['Math.atan(0.1 * 3.)', Math.atan(0.1 * 3)],
  ['Math.atan2(0.1, 0.7)', Math.atan2(0.1, 0.7)],
  ['Math.sinh(0.1 * 3.)', Math.sinh(0.1 * 3)],
  ['Math.cosh(0.1 * 3.)', Math.cosh(0.1 * 3)],
  ['Math.tanh(0.1 * 3.)', Math.tanh(0.1 * 3)],
  ['Math.asinh(0.1 * 3.)', Math.asinh(0.1 * 3)],
  ['Math.acosh(1.1 * 3.)', Math.acosh(1.1 * 3)],
  ['Math.atanh(0.1 * 3.)', Math.atanh(0.1 * 3)],
  ['Math.fround(0.1 * 0.2)', r(0.1 * 0.2)],
  ['fma(0.1, 10., -1.)', 0.1 * 10 - 1],
  ['ldexp(0.7 / 0.1, 1)', (0.7 / 0.1) * 2],
  ['ldexp(0.1, 4 - 1)', 0.1 * 8],
  ['floor(ldexp(0.7 / 0.1, 1))', Math.floor((0.7 / 0.1) * 2)],
  ['length(0.1 - 0.7)', Math.abs(0.1 - 0.7)],
  ['distance(0.1, 0.7)', Math.abs(0.1 - 0.7)],
  ['Math.PI / 180.', Math.PI / 180],
  ['TAU / 3.', (Math.PI * 2) / 3],
  ['Math.sqrt(Math.E) * Math.LN2', Math.sqrt(Math.E) * Math.LN2],
  ['Math.floor((0.7 as number) / 0.1)', Math.floor(0.7 / 0.1)],
];

const add = (a: number, b: number): number => r(r(a) + r(b));
const sub = (a: number, b: number): number => r(r(a) - r(b));
const mul = (a: number, b: number): number => r(r(a) * r(b));

const OVER_VECTORS: readonly (readonly [string, number])[] = [
  ['length(vec2(0.3, 0.4))', r(Math.sqrt(add(mul(0.3, 0.3), mul(0.4, 0.4))))],
  ['normalize(vec2(3., 4.)).x', r(3 / 5)],
  [
    'distance(vec2(0.1, 0.2), vec2(0.4, 0.6))',
    r(Math.sqrt(add(mul(sub(0.1, 0.4), sub(0.1, 0.4)), mul(sub(0.2, 0.6), sub(0.2, 0.6))))),
  ],
  ['dot(vec2(0.1, 0.2), vec2(0.3, 0.4))', add(mul(0.1, 0.3), mul(0.2, 0.4))],
  ['cross(vec3(0.1, 0.2, 0.3), vec3(0.4, 0.5, 0.6)).x', sub(mul(0.2, 0.6), mul(0.3, 0.5))],
  ['reflect(vec2(1., -1.), vec2(0., 1.)).y', 1],
  ['refract(vec2(0., -1.), vec2(0., 1.), 0.5).y', -1],
  ['faceForward(vec2(0., 1.), vec2(0., 1.), vec2(0., 1.)).y', -1],
  ['transpose(mat2x2f(1., 2., 3., 4.))[0].y', 3],
  ['determinant(mat2x2f(0.1, 0.2, 0.3, 0.4))', sub(mul(0.1, 0.4), mul(0.3, 0.2))],
];

const OVER_INTEGERS: readonly (readonly [string, number])[] = [
  ['countOneBits(255)', 8],
  ['countTrailingZeros(8)', 3],
  ['firstTrailingBit(12)', 2],
  ['reverseBits(u32(1))', 2 ** 31],
  ['countLeadingZeros(u32(1))', 31],
  ['firstLeadingBit(u32(255))', 7],
  ['extractBits(u32(255), u32(4), u32(4))', 15],
  ['insertBits(u32(0), u32(15), u32(4), u32(4))', 240],
];

const FORMS = [
  [
    'in a function',
    (e: string) => `export function f(): f32 { return ${e}; }`,
    /return (?:(?:f32|float)\()?([^;()]+)\)?;/,
  ],
  [
    'in an f32 constant',
    (e: string) => `const K: f32 = ${e};\nexport function f(): f32 { return K; }`,
    /const (?:float )?K(?:: f32)? = (?:(?:f32|float)\()?([^;()]+)\)?;/,
  ],
] as const;

describe('an expression of written numbers has the value of JavaScript', () => {
  for (const [place, form, line] of FORMS) {
    it.each(SCALARS)(`%s ${place}`, (expr, js) => {
      const halves = bothTake(`${HEAD}${form(expr)}\n`);
      const values = valuesOf(halves);
      expect(values.f32).toBe(r(js));
      expect(r(values.f64 as number)).toBe(r(js));
      const { wgsl, glsl } = emitted(halves);
      expect(r(written(wgsl, line))).toBe(r(js));
      expect(r(written(glsl, line))).toBe(r(js));
    });
  }
});

function f32Step(x: number): number {
  const word = new Uint32Array(new Float32Array([Math.abs(x)]).buffer);
  word[0]! += 1;
  return new Float32Array(word.buffer)[0]! - Math.abs(x);
}

describe('a builtin over a vector reads rounded components', () => {
  it.each(OVER_VECTORS)('%s within one f32 step, since no rule orders its sums', (expr, want) => {
    const halves = bothTake(`${HEAD}export function f(): f32 { return ${expr}; }\n`);
    expect(Math.abs((valuesOf(halves).f32 as number) - want)).toBeLessThanOrEqual(f32Step(want));
  });
});

describe('an integer builtin over written integers has its integer value', () => {
  it.each(OVER_INTEGERS)('%s', (expr, want) => {
    const halves = bothTake(`${HEAD}export function f(): f32 { return f32(${expr}); }\n`);
    expect(valuesOf(halves)).toEqual({ f32: r(want), f64: r(want) });
  });
});

it('the lists hold each math builtin that the compiler evaluates', () => {
  const names = [...Object.keys(MATH_FN_ARITY), ...Object.keys(MATH_EXPAND_ALIAS)].filter(
    (name) => isConstEvaluableMathFn(name) && !/^(dpd|fwidth)/.test(name),
  );
  const spelled: Record<string, string> = { f32: 'fround', pow: 'pow' };
  const all = [...SCALARS, ...OVER_VECTORS, ...OVER_INTEGERS].map(([e]) => e).join('\n');
  expect(names.filter((name) => !all.includes(`${spelled[name] ?? name}(`))).toEqual([]);
});
