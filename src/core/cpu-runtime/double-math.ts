import type { Libm } from '../libm/index.js';
import { map1 } from './lanes.js';
import type { Builtin } from './values.js';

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
    return near - (near * near * near - x) / (3 * near * near);
  };
  return {
    f64Cbrt: map1(cbrt),
    f64Expm1: map1(expm1),
    f64Log10: map1((x) => libm().logF64(x) * Math.LOG10E),
    f64Log1p: map1(log1p),
  };
}
