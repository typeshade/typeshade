import { boolT, f32T, f64T, i32T, u32T, type Expr, type ShaderType } from '../../ir/index.js';
import {
  absolute,
  between,
  calls,
  EXACT,
  operates,
  powersFrom,
  relative,
  returns,
  sampled,
  signedPowersFrom,
  wholeBelow,
  type F64Form,
  type Sampler,
  type Tolerance,
} from './form.js';
import { CANCELLING_SCALARS } from './cancelling.js';
import { productSums } from './product-sums.js';

function form(
  name: string,
  body: F64Form['body'],
  within: Tolerance,
  ...samplers: readonly Sampler[]
): F64Form {
  return {
    name,
    params: samplers.map(() => f64T),
    ret: f64T,
    body,
    sample: (random) => samplers.map((sampler) => sampled(f64T, sampler, random)),
    within,
  };
}

const builtin = (fn: string, within: Tolerance, ...samplers: readonly Sampler[]): F64Form =>
  form(fn, calls(fn), within, ...samplers);

const around =
  (center: number, narrowest: number): Sampler =>
  (random) =>
    center + (random() < 0.5 ? -1 : 1) * random() * 2 ** -Math.floor(random() * narrowest);

const ANY = signedPowersFrom(-30, 30);
const POSITIVE = powersFrom(-90, 90);
const NEAR_WHOLE = signedPowersFrom(-5, 40);
const UNIT = between(-1, 1);

const OPERATORS: readonly F64Form[] = [
  form('add', operates('+'), relative(46), ANY, ANY),
  form('sub', operates('-'), relative(46), ANY, ANY),
  form('mul', operates('*'), relative(45), ANY, ANY),
  form('div', operates('/'), relative(46), ANY, ANY),
  form('rem_of_whole', operates('%'), EXACT, wholeBelow(2 ** 40), (r) => 1 + wholeBelow(1000)(r)),
  form(
    'square',
    returns(([a]) => product(a!, a!)),
    relative(45),
    ANY,
  ),
  form(
    'scaled',
    returns(([a]) => product(a!, literal(0.25))),
    EXACT,
    ANY,
  ),
];

const BUILTINS: readonly F64Form[] = [
  builtin('abs', EXACT, ANY),
  builtin('acos', relative(44), UNIT),
  builtin('acosh', relative(44), (r) => 1 + powersFrom(-20, 60)(r)),
  builtin('asin', relative(44), UNIT),
  builtin('asinh', relative(44), signedPowersFrom(-30, 90)),
  builtin('atan', relative(44), signedPowersFrom(-40, 40)),
  builtin('atan2', relative(44), signedPowersFrom(-20, 20), signedPowersFrom(-20, 20)),
  builtin('atanh', relative(44), signedPowersFrom(-30, -1)),
  builtin('ceil', EXACT, NEAR_WHOLE),
  builtin('clamp', EXACT, between(-4, 4), between(-2, 0), between(0, 2)),
  builtin('cos', absolute(45), between(-100, 100)),
  builtin('cosh', relative(44), signedPowersFrom(-30, 5)),
  builtin('degrees', relative(45), ANY),
  builtin('distance', absolute(42), between(-10, 10), between(-10, 10)),
  builtin('exp', relative(45), between(-60, 88)),
  builtin('exp2', relative(45), between(-90, 127)),
  builtin('f64Cbrt', relative(44), signedPowersFrom(-90, 126)),
  builtin('f64Expm1', relative(45), signedPowersFrom(-40, 5)),
  builtin('f64Log10', relative(44), POSITIVE),
  builtin('f64Log1p', relative(44), powersFrom(-40, 60)),
  builtin('floor', EXACT, NEAR_WHOLE),
  builtin('fma', relative(45), between(1, 2), between(1, 2), between(0, 10)),
  builtin('fract', absolute(48), between(-1000, 1000)),
  builtin('inverseSqrt', relative(45), POSITIVE),
  builtin('length', EXACT, ANY),
  builtin('log', relative(45), POSITIVE),
  { ...builtin('log', relative(44), around(1, 20)), name: 'log_near_1' },
  builtin('log2', relative(45), POSITIVE),
  builtin('max', EXACT, ANY, ANY),
  builtin('min', EXACT, ANY, ANY),
  builtin('mix', absolute(42), between(0, 10), between(0, 10), between(0, 1)),
  builtin('mod', absolute(28), signedPowersFrom(-10, 16), signedPowersFrom(-4, 6)),
  builtin('pow', relative(40), powersFrom(-10, 10), between(-6, 6)),
  builtin('radians', relative(45), ANY),
  builtin('round', EXACT, NEAR_WHOLE),
  { ...builtin('round', EXACT, (r) => wholeBelow(2 ** 30)(r) + 0.5), name: 'round_half' },
  builtin('saturate', EXACT, between(-1, 2)),
  builtin('sign', EXACT, ANY),
  builtin('sin', absolute(45), between(-100, 100)),
  { ...builtin('sin', absolute(45), signedPowersFrom(6, 126)), name: 'sin_of_large' },
  builtin('sinh', relative(44), signedPowersFrom(-30, 5)),
  builtin('smoothstep', absolute(44), between(0, 1), between(1.1, 2), between(-0.5, 2.5)),
  builtin('sqrt', relative(47), POSITIVE),
  builtin('step', EXACT, UNIT, UNIT),
  builtin('tan', relative(44), between(-50, 50)),
  builtin('tanh', relative(44), signedPowersFrom(-30, 5)),
  builtin('trunc', EXACT, NEAR_WHOLE),
];

function literal(value: number): Expr {
  return { op: 'lit', type: f64T, value };
}

function product(a: Expr, b: Expr): Expr {
  return { op: 'binop', type: f64T, bop: '*', a, b };
}

const inAName = (n: number): string => String(n).replace('-', 'minus_').replace('.', '_');

const LITERAL_POWERS: readonly F64Form[] = [-3, -2, -1, -0.5, 0, 0.5, 1, 2, 3, 7, 32].map((n) =>
  form(
    `pow_${inAName(n)}`,
    returns(([a]) => ({ op: 'call', type: f64T, fn: 'pow', args: [a!, literal(n)] })),
    relative(41),
    powersFrom(-2, 3),
  ),
);

function conversion(from: ShaderType, to: ShaderType, fn: string, sampler: Sampler): F64Form {
  const name = (t: ShaderType): string => (t.kind === 'scalar' ? t.scalar : t.kind);
  return {
    name: `${name(to)}_of_${name(from)}`,
    params: [from],
    ret: to,
    body: calls(fn, to),
    sample: (random) =>
      from.kind === 'f64'
        ? [sampled(from, sampler, random)]
        : [from === boolT ? random() < 0.5 : sampler(random)],
    within: EXACT,
  };
}

const CONVERSIONS: readonly F64Form[] = [
  conversion(f32T, f64T, 'f64', (r) => Math.fround(ANY(r))),
  conversion(i32T, f64T, 'f64', (r) => wholeBelow(2 ** 32)(r) - 2 ** 31),
  conversion(u32T, f64T, 'f64', wholeBelow(2 ** 32)),
  conversion(boolT, f64T, 'f64', () => 0),
  conversion(f64T, i32T, 'i32', signedPowersFrom(-2, 33)),
  conversion(f64T, u32T, 'u32', signedPowersFrom(-2, 33)),
  conversion(f64T, f32T, 'f32', ANY),
];

export const SCALAR_FORMS: readonly F64Form[] = [
  ...OPERATORS,
  ...CANCELLING_SCALARS,
  ...productSums(f64T),
  ...BUILTINS,
  ...LITERAL_POWERS,
  ...CONVERSIONS,
];
