import { type Builtin, type CpuValue, isArr } from './values.js';

export const map1 =
  (f: (x: number) => number): Builtin =>
  (x) =>
    isArr(x) ? x.map((v) => f(v as number)) : f(x as number);

export const zip2 =
  (f: (a: number, b: number) => number): Builtin =>
  (a, b) => {
    const at = (v: CpuValue, i: number): number => (isArr(v) ? (v[i] as number) : (v as number));
    return isArr(a) ? (a as number[]).map((x, i) => f(x, at(b, i))) : f(a as number, at(b, 0));
  };
