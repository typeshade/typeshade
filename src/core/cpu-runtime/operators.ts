import { type CpuValue, isArr } from './values.js';
import type { BinOp, ShaderType } from '../ir/index.js';
import type { CmpOp } from '../ir/nodes.js';
import { type NumKind, scalarBin } from '../scalar-arith.js';

export function applyBin(bop: BinOp, a: CpuValue, b: CpuValue, kind: NumKind = 'f32'): CpuValue {
  if (isArr(a) && isArr(b))
    return a.map((x, i) => scalarBin(bop, x as number, b[i] as number, kind));
  if (isArr(a)) return a.map((x) => scalarBin(bop, x as number, b as number, kind));
  if (isArr(b)) return b.map((y) => scalarBin(bop, a as number, y as number, kind));
  return scalarBin(bop, a as number, b as number, kind);
}

export const comparesAsF32 = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar === 'f32') || (t.kind === 'vec' && t.elem === 'f32');

function compareScalars(cop: CmpOp, a: number, b: number, f32: boolean): boolean {
  switch (cop) {
    case '<':
      return a < b;
    case '>':
      return a > b;
    case '<=':
      return a <= b;
    case '>=':
      return a >= b;
    case '==':
      return f32 ? Math.fround(a) === Math.fround(b) : a === b;
    case '!=':
      return f32 ? Math.fround(a) !== Math.fround(b) : a !== b;
  }
}

export function compareValues(cop: CmpOp, a: CpuValue, b: CpuValue, f32: boolean): CpuValue {
  if (isArr(a) && isArr(b)) {
    return a.map((v, i) => compareScalars(cop, v as number, b[i] as number, f32));
  }
  return compareScalars(cop, a as number, b as number, f32);
}

export function selectComponents(
  cond: readonly CpuValue[],
  ifTrue: CpuValue,
  ifFalse: CpuValue,
): CpuValue {
  const t = ifTrue as CpuValue[];
  const f = ifFalse as CpuValue[];
  return cond.map((c, i) => (c ? t[i]! : f[i]!)) as unknown as CpuValue;
}
