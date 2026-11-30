import { zip2 } from '../lanes.js';
import { matDeterminant, matTranspose } from '../matrix.js';
import { type Builtin, type CpuValue, isArr } from '../values.js';

const dotOf = (a: CpuValue, b: CpuValue): number =>
  isArr(a)
    ? (a as number[]).reduce((s, v, i) => s + v * ((b as number[])[i] as number), 0)
    : (a as number) * (b as number);

const scale = (v: CpuValue, k: number): CpuValue =>
  isArr(v) ? (v as number[]).map((x) => x * k) : (v as number) * k;

const sub = zip2((a, b) => a - b);

export const vectorBuiltins: Record<string, Builtin> = {
  reflect: (i, nrm) => sub(i, scale(nrm, 2 * dotOf(nrm, i))),
  refract: (i, nrm, eta) => {
    const e = eta as number;
    const d = dotOf(nrm, i);
    const k = 1 - e * e * (1 - d * d);
    if (k < 0) return isArr(i) ? (i as number[]).map(() => 0) : 0;
    return sub(scale(i, e), scale(nrm, e * d + Math.sqrt(k)));
  },
  faceForward: (nrm, i, nref) => (dotOf(nref, i) < 0 ? nrm : scale(nrm, -1)),
  determinant: (m) => matDeterminant(m as number[]),
  transpose: (m) => matTranspose(m as number[]),
  length: (v) =>
    isArr(v)
      ? Math.sqrt((v as number[]).reduce((s, c) => s + (c as number) * (c as number), 0))
      : Math.abs(v as number),
  dot: (a, b) =>
    (a as number[]).reduce((s, c, i) => s + (c as number) * ((b as number[])[i] as number), 0),
  distance: (a, b) =>
    isArr(a)
      ? Math.sqrt(
          (a as number[]).reduce((s, c, i) => {
            const d = (c as number) - ((b as number[])[i] as number);
            return s + d * d;
          }, 0),
        )
      : Math.abs((a as number) - (b as number)),
  normalize: (v) => {
    const a = v as number[];
    const l = Math.sqrt(a.reduce((s, c) => s + (c as number) * (c as number), 0));
    return a.map((c) => (c as number) / l);
  },
  cross: (a, b) => {
    const u = a as number[],
      w = b as number[];
    return [
      u[1]! * w[2]! - u[2]! * w[1]!,
      u[2]! * w[0]! - u[0]! * w[2]!,
      u[0]! * w[1]! - u[1]! * w[0]!,
    ];
  },
  any: (v) => (v as boolean[]).some((x) => x === true),
  all: (v) => (v as boolean[]).every((x) => x === true),
};
