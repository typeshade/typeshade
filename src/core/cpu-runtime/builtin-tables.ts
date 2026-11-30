import { collectionBuiltins } from './builtins/collection.js';
import { conversionBuiltins } from './builtins/conversion.js';
import { integerBuiltins } from './builtins/integer.js';
import { packingBuiltins } from './builtins/packing.js';
import { subgroupBuiltins } from './builtins/subgroup.js';
import { vectorBuiltins } from './builtins/vector.js';
import { map1, zip2 } from './lanes.js';
import { type Builtin, type CpuValue, isArr } from './values.js';
import { type Libm, makeLibm } from '../libm/index.js';
import {
  EXACT_BUILTINS,
  intDiv,
  intRem,
  maxNum,
  minNum,
  roundTiesToEven,
} from '../scalar-arith.js';

export interface Componentwise {
  readonly lane: (...xs: number[]) => number;
  readonly vector: number | 'any';
}

export const COMPONENTWISE = {
  sin: { lane: (x: number): number => LIBM.sinF64(x), vector: 0 },
  cos: { lane: (x: number): number => LIBM.cosF64(x), vector: 0 },
  tan: { lane: (x: number): number => LIBM.tanF64(x), vector: 0 },
  asin: { lane: (x: number): number => LIBM.asinF64(x), vector: 0 },
  acos: { lane: (x: number): number => LIBM.acosF64(x), vector: 0 },
  atan: { lane: (x: number): number => LIBM.atanF64(x), vector: 0 },
  sinh: { lane: (x: number): number => LIBM.sinhF64(x), vector: 0 },
  cosh: { lane: (x: number): number => LIBM.coshF64(x), vector: 0 },
  tanh: { lane: (x: number): number => LIBM.tanhF64(x), vector: 0 },
  asinh: { lane: (x: number): number => LIBM.asinhF64(x), vector: 0 },
  acosh: { lane: (x: number): number => LIBM.acoshF64(x), vector: 0 },
  atanh: { lane: (x: number): number => LIBM.atanhF64(x), vector: 0 },
  exp: { lane: (x: number): number => LIBM.expF64(x), vector: 0 },
  log: { lane: (x: number): number => LIBM.logF64(x), vector: 0 },
  log2: { lane: (x: number): number => LIBM.log2F64(x), vector: 0 },
  sqrt: { lane: Math.sqrt, vector: 0 },
  exp2: { lane: (x: number): number => LIBM.exp2F64(x), vector: 0 },
  inverseSqrt: { lane: (x: number): number => 1 / Math.sqrt(x), vector: 0 },
  trunc: { lane: Math.trunc, vector: 0 },
  round: { lane: roundTiesToEven, vector: 0 },
  floor: { lane: Math.floor, vector: 0 },
  ceil: { lane: Math.ceil, vector: 0 },
  abs: { lane: Math.abs, vector: 0 },
  sign: { lane: Math.sign, vector: 0 },
  radians: { lane: (d: number): number => (d * Math.PI) / 180, vector: 0 },
  degrees: { lane: (r: number): number => (r * 180) / Math.PI, vector: 0 },
  fract: { lane: EXACT_BUILTINS.fract, vector: 0 },
  saturate: { lane: EXACT_BUILTINS.saturate, vector: 0 },
  atan2: { lane: (y: number, x: number): number => LIBM.atan2F64(y, x), vector: 0 },
  mod: { lane: (a: number, b: number): number => a - b * Math.floor(a / b), vector: 0 },
  pow: { lane: (x: number, y: number): number => LIBM.powF64(x, y), vector: 0 },
  ldexp: { lane: (x: number, e: number): number => LIBM.ldexpF64(x, e), vector: 0 },
  fma: { lane: (x: number, y: number, z: number): number => Math.fround(x * y + z), vector: 0 },
  min: { lane: minNum, vector: 'any' },
  max: { lane: maxNum, vector: 'any' },
  clamp: { lane: EXACT_BUILTINS.clamp, vector: 0 },
  mix: { lane: (a: number, b: number, t: number): number => a + (b - a) * t, vector: 'any' },
  smoothstep: {
    lane: (a: number, b: number, v: number): number => {
      const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    },
    vector: 2,
  },
  step: { lane: EXACT_BUILTINS.step, vector: 1 },
} as const satisfies Readonly<Record<string, Componentwise>>;

const CW = COMPONENTWISE;

function applyMinMax(f: (a: number, b: number) => number, a: CpuValue, b: CpuValue): number[] {
  if (isArr(a) && isArr(b)) return a.map((x, i) => f(x as number, b[i] as number));
  if (isArr(a)) return a.map((x) => f(x as number, b as number));
  return (b as number[]).map((y) => f(a as number, y as number));
}

function clampVal(x: CpuValue, lo: CpuValue, hi: CpuValue): CpuValue {
  const c = CW.clamp.lane;
  if (isArr(x)) {
    const loA = isArr(lo) ? (lo as number[]) : null;
    const hiA = isArr(hi) ? (hi as number[]) : null;
    return (x as number[]).map((v, i) =>
      c(
        v as number,
        loA ? (loA[i] as number) : (lo as number),
        hiA ? (hiA[i] as number) : (hi as number),
      ),
    );
  }
  return c(x as number, lo as number, hi as number);
}

function mixVal(a: CpuValue, b: CpuValue, t: CpuValue): CpuValue {
  const m = CW.mix.lane;
  if (isArr(a) || isArr(b) || isArr(t)) {
    const n = (isArr(a) ? a : isArr(b) ? b : (t as number[])).length;
    const at = (v: CpuValue, i: number): number => (isArr(v) ? (v[i] as number) : (v as number));
    return Array.from({ length: n }, (_, i) => m(at(a, i), at(b, i), at(t, i)));
  }
  return m(a as number, b as number, t as number);
}

export const mathBuiltins: Record<string, Builtin> = {
  ldexp: zip2(CW.ldexp.lane),
  __fround: map1(Math.fround),
  sin: map1(CW.sin.lane),
  cos: map1(CW.cos.lane),
  tan: map1(CW.tan.lane),
  asin: map1(CW.asin.lane),
  acos: map1(CW.acos.lane),
  atan: map1(CW.atan.lane),
  sinh: map1(CW.sinh.lane),
  cosh: map1(CW.cosh.lane),
  tanh: map1(CW.tanh.lane),
  asinh: map1(CW.asinh.lane),
  acosh: map1(CW.acosh.lane),
  atanh: map1(CW.atanh.lane),
  exp: map1(CW.exp.lane),
  log: map1(CW.log.lane),
  log2: map1(CW.log2.lane),
  sqrt: map1(CW.sqrt.lane),
  exp2: map1(CW.exp2.lane),
  inverseSqrt: map1(CW.inverseSqrt.lane),
  trunc: map1(CW.trunc.lane),
  round: map1(CW.round.lane),
  floor: map1(CW.floor.lane),
  ceil: map1(CW.ceil.lane),
  abs: map1(CW.abs.lane),
  sign: map1(CW.sign.lane),
  radians: map1(CW.radians.lane),
  degrees: map1(CW.degrees.lane),
  atan2: (y, x) =>
    isArr(y)
      ? (y as number[]).map((v, i) =>
          CW.atan2.lane(v as number, isArr(x) ? ((x as number[])[i] as number) : (x as number)),
        )
      : CW.atan2.lane(y as number, x as number),
  mod: (x, y) => {
    const fm = CW.mod.lane;
    return isArr(x)
      ? (x as number[]).map((v, i) =>
          fm(v as number, isArr(y) ? ((y as number[])[i] as number) : (y as number)),
        )
      : fm(x as number, y as number);
  },
  min: (a, b) =>
    isArr(a) || isArr(b) ? applyMinMax(CW.min.lane, a, b) : CW.min.lane(a as number, b as number),
  max: (a, b) =>
    isArr(a) || isArr(b) ? applyMinMax(CW.max.lane, a, b) : CW.max.lane(a as number, b as number),
  clamp: (x, lo, hi) => clampVal(x, lo, hi),
  saturate: map1(CW.saturate.lane),
  mix: (a, b, t) => mixVal(a, b, t),
  smoothstep: (e0, e1, x) => {
    const ss = CW.smoothstep.lane;
    return isArr(x)
      ? (x as number[]).map((v, i) =>
          ss(
            isArr(e0) ? ((e0 as number[])[i] as number) : (e0 as number),
            isArr(e1) ? ((e1 as number[])[i] as number) : (e1 as number),
            v as number,
          ),
        )
      : ss(e0 as number, e1 as number, x as number);
  },
  step: (edge, x) => {
    const s = CW.step.lane;
    return isArr(x)
      ? (x as number[]).map((v, i) =>
          s(isArr(edge) ? (edge[i] as number) : (edge as number), v as number),
        )
      : s(edge as number, x as number);
  },
  pow: (a, b) =>
    isArr(a)
      ? (a as number[]).map((x, i) =>
          CW.pow.lane(x as number, isArr(b) ? ((b as number[])[i] as number) : (b as number)),
        )
      : CW.pow.lane(a as number, b as number),
  fract: map1(CW.fract.lane),
  fma: (a, b, c) => {
    const f = CW.fma.lane;
    const at = (v: CpuValue, i: number): number => (isArr(v) ? (v[i] as number) : (v as number));
    return isArr(a)
      ? (a as number[]).map((x, i) => f(x as number, at(b, i), at(c, i)))
      : f(a as number, b as number, c as number);
  },
};

export const BUILTINS: Record<string, Builtin> = {
  ...vectorBuiltins,
  ...integerBuiltins,
  ...mathBuiltins,
  ...conversionBuiltins,
  ...packingBuiltins,
  ...subgroupBuiltins,
  ...collectionBuiltins,
};

export const LIBM: Libm = makeLibm({ B: BUILTINS, L: COMPONENTWISE, intDiv, intRem });
