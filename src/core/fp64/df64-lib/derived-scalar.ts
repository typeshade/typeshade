import {
  abs,
  f64T,
  floor,
  fn,
  i32T,
  Let,
  max,
  min,
  pow,
  sqrt,
  toF32,
  toU32,
  type FuncDecl,
  type ReadonlyNode,
} from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import { call64, either, literal, signed, type F64 } from './f64-terms.js';

const PAST_ONE = 2 ** 60;
const PAST_WHOLE = 2 ** 46;

const atMost = (limit: number, x: F64): F64 => min(literal(limit), x);
const halfExpm1 = (x: F64): F64 => Let(call64('df64_halfExpm1', x));
const reciprocalOfExp = (half: F64): F64 => literal(1).div(atMost(PAST_ONE, half).mul(2).add(1));
const log1pOfDouble = (half: F64): F64 => call64('df64_log1pOfDouble', half);
const cosineOf = (sine: F64): F64 => sqrt(literal(1).sub(sine).mul(sine.add(1)));
const wholeBits = (x: F64): ReadonlyNode<'i32'> => callFn('df64_wholeBits', i32T, x);
const within = (x: F64, low: number, high: number): F64 => min(max(x, literal(low)), literal(high));

const SCALAR: Readonly<Record<string, (...args: F64[]) => ReadonlyNode>> = {
  ceil: (x) => floor(x!.neg()).neg(),
  trunc: (x) => either(x!.lt(0), call64('ceil', x!), floor(x!)),
  sign: (x) => either(x!.gt(0), literal(1), either(x!.lt(0), literal(-1), x!)),
  clamp: (x, low, high) => min(max(x!, low!), high!),
  saturate: (x) => within(x!, 0, 1),
  step: (edge, x) => either(x!.ge(edge!), literal(1), literal(0)),
  smoothstep: (low, high, x) => {
    const flat = Let(low!.eq(high!));
    const width = either(flat, literal(1), high!.sub(low!));
    const sloped = within(x!.sub(low!).div(width), 0, 1);
    const t = Let(either(flat, either(x!.gt(low!), literal(1), literal(0)), sloped));
    return t.mul(t).mul(literal(3).sub(t.mul(2)));
  },
  log10: (x) => call64('log', x!).mul(Math.LOG10E),
  log1p: (x) => log1pOfDouble(x!.mul(0.5)),
  expm1: (x) => halfExpm1(x!).mul(2),
  cbrt: (x) => {
    const isLarge = Let(abs(toF32(x!)).gt(1));
    const byPowerOf2 = (value: F64, power: number): F64 =>
      either(isLarge, value.mul(2 ** power), value.mul(2 ** -power));
    const size = Let(byPowerOf2(Let(abs(x!)), -60));
    const near = Let(call64('f64', pow(toF32(size), 1 / 3)));
    const cube = Let(near.mul(near).mul(near));
    const inside = near.gt(0).and(near.lt(PAST_ONE));
    const fine = near.mul(cube.add(size.mul(2)).div(cube.mul(2).add(size)));
    return signed(x!, byPowerOf2(Let(either(inside, fine, near)), 20));
  },
  degrees: (x) => x!.mul(180 / Math.PI),
  radians: (x) => x!.mul(Math.PI / 180),
  distance: (a, b) => abs(a!.sub(b!)),
  fma: (a, b, c) => a!.mul(b!).add(c!),
  rem: (a, b) => {
    const [x, y] = [Let(abs(a!)), Let(abs(b!))];
    const whole = Let(floor(x.div(y)));
    const near = Let(x.sub(y.mul(whole)));
    const isBelow = Let(near.lt(0));
    const above = Let(either(isBelow, near.add(y), near));
    const rest = either(above.ge(y), above.sub(y), above);
    const hasNoBit = whole.ge(PAST_WHOLE).and(isBelow.or(near.ge(0)));
    return either(x.lt(y), a!, signed(a!, either(hasNoBit, literal(0), rest)));
  },
  mod: (a, b) => {
    const rest = Let(call64('df64_rem', a!, b!));
    const across = b!.lt(0).select(rest.gt(0), rest.lt(0));
    return either(across, rest.add(b!), rest);
  },
  asin: (x) => call64('atan2', x!, cosineOf(x!)),
  acos: (x) => call64('atan2', cosineOf(x!), x!),
  atan: (x) => call64('atan2', x!, literal(1)),
  sinh: (x) => {
    const half = halfExpm1(abs(x!));
    return signed(x!, half.add(atMost(PAST_ONE, half).mul(reciprocalOfExp(half))));
  },
  cosh: (x) => {
    const half = halfExpm1(abs(x!));
    return half.add(reciprocalOfExp(half).mul(0.5).add(0.5));
  },
  tanh: (x) => {
    const half = halfExpm1(atMost(20, abs(x!)).mul(2));
    return signed(x!, half.div(half.add(1)));
  },
  asinh: (x) => {
    const a = Let(abs(x!));
    const square = Let(a.mul(a));
    const beyond = square.div(sqrt(square.add(1)).add(1));
    return signed(x!, log1pOfDouble(a.mul(0.5).add(either(a.lt(PAST_ONE), beyond, a).mul(0.5))));
  },
  acosh: (x) => {
    const above = Let(x!.sub(1));
    const square = either(above.lt(0), above, above.mul(above.add(2)));
    const root = either(above.lt(PAST_ONE), sqrt(square), above);
    return log1pOfDouble(above.mul(0.5).add(root.mul(0.5)));
  },
  atanh: (x) => {
    const a = Let(abs(x!));
    return signed(x!, log1pOfDouble(a.div(literal(1).sub(a))).mul(0.5));
  },
  pow: (x, y) => {
    const size = Let(call64('exp2', y!.mul(call64('log2', abs(x!)))));
    const half = Let(y!.mul(0.5));
    const odd = floor(half).ne(half);
    const ofNegative = either(floor(y!).eq(y!), either(odd, size.neg(), size), call64('log2', x!));
    return either(y!.eq(0), literal(1), either(x!.lt(0), ofNegative, size));
  },
  toI32: (x) => wholeBits(call64('trunc', within(x!, -(2 ** 31), 2 ** 31 - 1))),
  toU32: (x) => toU32(wholeBits(floor(within(x!, 0, 2 ** 32 - 1)))),
};

export function derivedScalar(name: string): FuncDecl | undefined {
  const body = SCALAR[name];
  if (body === undefined) return undefined;
  const names = ['a', 'b', 'c'].slice(0, body.length);
  return fn(`df64_${name}`, Object.fromEntries(names.map((n) => [n, f64T])), (p) =>
    body(...names.map((n) => p[n] as F64)),
  ).decl;
}

export const LARGEST_WHOLE_POWER = 32;

export function wholePower(exponent: number): FuncDecl {
  return fn(`df64_pow${exponent}`, { x: f64T }, ({ x }) => {
    const power = (n: number): F64 => {
      if (n === 1) return x;
      if (n % 2 === 1) return power(n - 1).mul(x);
      const half = Let(power(n / 2));
      return half.mul(half);
    };
    return power(exponent);
  }).decl;
}
