import type { Expr, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT, f32T, i32T, typeKey, u32T } from '../../../core/ir/types.js';
import { startTagOf } from '../union/registry.js';
import { zeroArrayOf } from '../large-zero/marker.js';
import { isOptional, logicalTypeKey, optionalAbsence } from './registry.js';

export type StructLookup = (name: string) => StructDecl | undefined;

// Why: the zero is spelled out as an expression so that the CPU oracle and GLSL ES 3.00 start the
// value where WGSL's zero constructor would.
export function zeroOfInner(inner: ShaderType, structs: StructLookup): Expr {
  switch (inner.kind) {
    case 'scalar': {
      const k = typeKey(inner);
      if (k === 'bool') return { op: 'lit', type: boolT, value: false };
      if (k === 'i32') return { op: 'lit', type: i32T, value: 0 };
      if (k === 'u32') return { op: 'lit', type: u32T, value: 0 };
      // Why: a key type is a u32 id (`keysOf`), so it took the integer arm above.
      return { op: 'lit', type: f32T, value: 0 };
    }
    case 'f64':
      return { op: 'lit', type: inner, value: 0 };
    case 'vec': {
      const elemT =
        inner.elem === 'f32'
          ? f32T
          : inner.elem === 'i32'
            ? i32T
            : inner.elem === 'u32'
              ? u32T
              : boolT;
      const zero: Expr =
        inner.elem === 'bool'
          ? { op: 'lit', type: boolT, value: false }
          : { op: 'lit', type: elemT, value: 0 };
      return { op: 'construct', type: inner, args: Array.from({ length: inner.n }, () => zero) };
    }
    case 'vec64': {
      const zero: Expr = { op: 'lit', type: { kind: 'f64' }, value: 0 };
      return { op: 'construct', type: inner, args: Array.from({ length: inner.n }, () => zero) };
    }
    case 'mat': {
      const column: ShaderType =
        inner.elem === 'f64'
          ? { kind: 'vec64', n: inner.rows }
          : { kind: 'vec', n: inner.rows, elem: 'f32' };
      const zero = zeroOfInner(column, structs);
      return { op: 'construct', type: inner, args: Array.from({ length: inner.cols }, () => zero) };
    }
    case 'array': {
      const elem = zeroOfInner(inner.elem, structs);
      return zeroArrayOf(inner, elem);
    }
    case 'struct': {
      const decl = structs(inner.name);
      return {
        op: 'construct',
        type: inner,
        args: (decl?.fields ?? []).map(
          (f, i) => (i === 0 ? startTagOf(inner) : undefined) ?? zeroOfInner(f.type, structs),
        ),
      };
    }
    default:
      return { op: 'construct', type: inner, args: [] };
  }
}

export function absentOf(
  opt: ShaderType,
  inner: ShaderType,
  structs: StructLookup,
  absence: 1 | 2 = optionalAbsence(opt) === 2 ? 2 : 1,
): Expr {
  return {
    op: 'construct',
    type: opt,
    args: [
      zeroOfInner(inner, structs),
      { op: 'lit', type: boolT, value: false },
      ...(optionalAbsence(opt) === 3
        ? [{ op: 'lit' as const, type: boolT, value: absence === 2 }]
        : []),
    ],
  };
}

export function knownPresence(value: Expr): boolean | undefined {
  if (value.op !== 'construct' || !isOptional(value.type)) return undefined;
  const present = value.args[1];
  return present?.op === 'lit' ? present.value === true : undefined;
}

const isPlace = (e: Expr): boolean =>
  e.op === 'varref' ||
  e.op === 'param' ||
  (e.op === 'member' && isPlace(e.base)) ||
  (e.op === 'index' && isPlace(e.base) && (e.idx.op === 'lit' || isPlace(e.idx)));

const isRereadable = (e: Expr): boolean =>
  isPlace(e) || (e.op === 'construct' && e.args.every(isPlace));

const valuesAlone = new WeakSet<Expr>();
const valuesWithTheirFlag = new WeakSet<Expr>();

export const goesWithItsFlag = (value: Expr): boolean => valuesWithTheirFlag.has(value);

export function noteItsFlagIsRead(value: Expr): void {
  valuesWithTheirFlag.add(value);
}

export function withoutItsState(value: Expr): Expr {
  valuesAlone.add(value);
  return value;
}

export function optionalHolding(value: Expr): Expr | undefined {
  if (value.op !== 'member' || value.field !== 'value' || valuesAlone.has(value)) return undefined;
  return optionalAbsence(value.base.type) !== undefined && isRereadable(value.base)
    ? value.base
    : undefined;
}

export function presentOf(opt: ShaderType, value: Expr): Expr {
  const holder = optionalHolding(value);
  if (holder !== undefined) noteItsFlagIsRead(value);
  if (holder !== undefined && logicalTypeKey(holder.type) === logicalTypeKey(opt)) return holder;
  const flag: Expr =
    holder === undefined ? { op: 'lit', type: boolT, value: true } : presentFlagOf(holder);
  const isNull: Expr =
    holder !== undefined && optionalAbsence(holder.type) === 2
      ? notOf(flag)
      : { op: 'lit', type: boolT, value: false };
  return {
    op: 'construct',
    type: opt,
    args: [value, flag, ...(optionalAbsence(opt) === 3 ? [isNull] : [])],
  };
}

export function valueOf(v: Expr, inner: ShaderType): Expr {
  return { op: 'member', type: inner, base: v, field: 'value' };
}

export function presentFlagOf(v: Expr): Expr {
  return { op: 'member', type: boolT, base: v, field: 'present' };
}

export function notOf(b: Expr): Expr {
  return {
    op: 'compare',
    type: boolT,
    cop: '==',
    a: b,
    b: { op: 'lit', type: boolT, value: false },
  };
}
