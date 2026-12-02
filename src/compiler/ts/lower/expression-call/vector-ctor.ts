import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { boolT, f32T, i32T, u32T } from '../../../../core/ir/types.js';
import type { VecCtorElem } from '../constructors.js';

export function ctorZero(elem: VecCtorElem): Expr | undefined {
  const t = elem === 'f32' ? f32T : elem === 'i32' ? i32T : elem === 'u32' ? u32T : undefined;
  if (t) return { op: 'lit', type: t, value: 0 };
  return elem === 'bool' ? { op: 'lit', type: boolT, value: false } : undefined;
}

export function ctorElemType(elem: VecCtorElem): ShaderType | undefined {
  if (elem === 'f32') return f32T;
  if (elem === 'i32') return i32T;
  if (elem === 'u32') return u32T;
  if (elem === 'bool') return boolT;
  return undefined;
}

export function vectorCtorType(n: 2 | 3 | 4, elem: VecCtorElem): ShaderType {
  if (elem === 'f64') return { kind: 'vec64', n };
  return { kind: 'vec', n, elem };
}

export function isConvertibleVector(
  t: ShaderType,
  ctor: { n: 2 | 3 | 4; elem: VecCtorElem },
): boolean {
  if (ctor.elem === 'f64') return false;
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

export function flattenF64VectorArgs(args: readonly Expr[]): Expr[] {
  const flattened: Expr[] = [];
  for (const arg of args) {
    if (arg.type.kind !== 'vec64') {
      flattened.push(arg);
      continue;
    }
    for (const field of 'xyzw'.slice(0, arg.type.n)) {
      flattened.push({ op: 'member', type: { kind: 'f64' }, base: arg, field });
    }
  }
  return flattened;
}

export function vectorComponentCount(args: readonly Expr[]): number {
  return args.reduce((count, arg) => {
    if (arg.type.kind === 'vec' || arg.type.kind === 'vec64') return count + arg.type.n;
    return count + 1;
  }, 0);
}
