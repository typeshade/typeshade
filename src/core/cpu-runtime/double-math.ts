import type { Libm } from '../libm/index.js';
import { map1 } from './lanes.js';
import type { Builtin } from './values.js';

const LOG10_2_HIGH = 0.30102999566361177;
const LOG10_2_LOW = 3.694239077158931e-13;

const SPLIT = 134217729;

function productError(a: number, b: number, product: number): number {
  const [c, d] = [SPLIT * a, SPLIT * b];
  const [aHigh, bHigh] = [c - (c - a), d - (d - b)];
  const [aLow, bLow] = [a - aHigh, b - bHigh];
  return aLow * bLow - (product - aHigh * bHigh - aLow * bHigh - aHigh * bLow);
}

function binaryParts(x: number): readonly [mantissa: number, exponent: number] {
  let exponent = Math.floor(Math.log2(x));
  if (exponent < 0) exponent += 1;
  const half = Math.trunc(exponent / 2);
  let mantissa = x / 2 ** half / 2 ** (exponent - half);
  while (mantissa >= 2) [mantissa, exponent] = [mantissa / 2, exponent + 1];
  while (mantissa < 0.5) [mantissa, exponent] = [mantissa * 2, exponent - 1];
  return [mantissa, exponent];
}

export function doubleMath(libm: () => Libm): Record<string, Builtin> {
  const log1p = (x: number): number => {
    const sum = 1 + x;
    return sum === 1 || sum === Infinity ? x : (libm().logF64(sum) * x) / (sum - 1);
  };
  const expm1 = (x: number): number => {
    const power = libm().expF64(x);
    if (power === 1) return x;
    if (power - 1 === -1 || power === Infinity) return power - 1;
    return ((power - 1) * x) / libm().logF64(power);
  };
  const cbrt = (x: number): number => {
    if (x === 0 || !Number.isFinite(x)) return x;
    const near = Math.sign(x) * libm().powF64(Math.abs(x), 1 / 3);
    const square = near * near;
    const cube = square * near;
    const cubeError = productError(square, near, cube) + productError(near, near, square) * near;
    const step = (x - cube - cubeError) / (3 * square);
    return Math.abs(step) < Math.abs(near) * 1e-13 ? near + step : near;
  };
  const log10 = (x: number): number => {
    if (!(x > 0) || x === Infinity) return libm().logF64(x);
    const [mantissa, exponent] = binaryParts(x);
    const near = exponent * LOG10_2_LOW + Math.LOG10E * libm().logF64(mantissa);
    return near + exponent * LOG10_2_HIGH;
  };
  return {
    f64Cbrt: map1(cbrt),
    f64Expm1: map1(expm1),
    f64Log10: map1(log10),
    f64Log1p: map1(log1p),
  };
}
