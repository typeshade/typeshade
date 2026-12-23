import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { boolT, f32T, f64T, i32T, u32T } from '../../../../core/ir/types.js';
import type { VecCtorElem } from '../constructors.js';

const COMPONENT: Readonly<Record<VecCtorElem, { type: ShaderType; zero: number | boolean }>> = {
  f32: { type: f32T, zero: 0 },
  i32: { type: i32T, zero: 0 },
  u32: { type: u32T, zero: 0 },
  f64: { type: f64T, zero: 0 },
  bool: { type: boolT, zero: false },
};

export function ctorElemType(elem: VecCtorElem): ShaderType {
  return COMPONENT[elem].type;
}

export function ctorZero(elem: VecCtorElem): Expr {
  const { type, zero } = COMPONENT[elem];
  return { op: 'lit', type, value: zero };
}

export function vectorCtorType(n: 2 | 3 | 4, elem: VecCtorElem): ShaderType {
  if (elem === 'f64') return { kind: 'vec64', n };
  return { kind: 'vec', n, elem };
}

export function isConvertibleVector(
  t: ShaderType,
  ctor: { n: 2 | 3 | 4; elem: VecCtorElem },
): boolean {
  if (t.kind === 'vec64') return t.n === ctor.n && ctor.elem !== 'f64';
  return t.kind === 'vec' && t.n === ctor.n && t.elem !== ctor.elem;
}

export function isVectorCtorScalar(t: ShaderType, elem: VecCtorElem): boolean {
  if (elem === 'f64') return t.kind === 'f64';
  return t.kind === 'scalar' && t.scalar === elem;
}

export function isVectorCtorArg(t: ShaderType, elem: VecCtorElem): boolean {
  if (elem === 'f64') return t.kind === 'f64' || t.kind === 'vec64';
  return isVectorCtorScalar(t, elem) || (t.kind === 'vec' && t.elem === elem);
}

export function vectorComponentCount(args: readonly Expr[]): number {
  return args.reduce((count, arg) => {
    if (arg.type.kind === 'vec' || arg.type.kind === 'vec64') return count + arg.type.n;
    return count + 1;
  }, 0);
}
