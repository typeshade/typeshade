import type { Expr, StructDecl } from '../../../core/ir/nodes.js';
import { boolT, f32T, i32T, u32T, type ShaderType } from '../../../core/ir/types.js';
import { logicalTypeKey } from '../optional.js';

export const LARGE_ZERO_LIMIT = 65536;

type ArrayType = Extract<ShaderType, { kind: 'array' }>;

export function isLargeZero(e: Expr): boolean {
  return e.op === 'construct' && e.type.kind === 'array' && e.args.length === 0;
}

function literalCount(e: Expr): number {
  if (e.op !== 'construct') return 1;
  if (isLargeZero(e)) return 1;
  return e.args.reduce((sum, a) => sum + literalCount(a), 1);
}

export function zeroArrayOf(type: ArrayType, elem: Expr): Expr {
  const size = type.size ?? 0;
  if (!(size * literalCount(elem) <= LARGE_ZERO_LIMIT)) return { op: 'construct', type, args: [] };
  return { op: 'construct', type, args: Array.from({ length: size }, () => elem) };
}

export function isZeroValue(e: Expr): boolean {
  if (e.op === 'lit') return e.value === 0 || e.value === false;
  if (e.op !== 'construct') return false;
  return isLargeZero(e) || (e.args.length > 0 && e.args.every(isZeroValue));
}

export function zeroOfType(
  type: ShaderType,
  structs: ReadonlyMap<string, StructDecl>,
): Expr | undefined {
  switch (type.kind) {
    case 'scalar': {
      const k = logicalTypeKey(type);
      if (k === 'bool') return { op: 'lit', type: boolT, value: false };
      if (k === 'f32') return { op: 'lit', type: f32T, value: 0 };
      if (k === 'i32') return { op: 'lit', type: i32T, value: 0 };
      if (k === 'u32') return { op: 'lit', type: u32T, value: 0 };
      return undefined;
    }
    case 'vec': {
      const elemT = type.elem === 'f32' ? f32T : type.elem === 'i32' ? i32T : u32T;
      const z: Expr = { op: 'lit', type: elemT, value: 0 };
      return { op: 'construct', type, args: Array.from({ length: type.n }, () => z) };
    }
    case 'array': {
      const elem = zeroOfType(type.elem, structs);
      return elem === undefined || type.size === undefined ? undefined : zeroArrayOf(type, elem);
    }
    case 'struct': {
      const decl = structs.get(type.name);
      if (decl === undefined) return undefined;
      const args = decl.fields.map((f) => zeroOfType(f.type, structs));
      return args.every((a) => a !== undefined) ? { op: 'construct', type, args: args as Expr[] } : undefined;
    }
    default:
      return undefined;
  }
}
