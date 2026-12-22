// Implements: Rule 5.2, Rule 5.3 (docs/language-design.md; traced in reqs/).

import { logicalTypeKey as typeKey } from './optional.js';
import type { Expression } from 'typescript/ast';
import type { BinOp, Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import {
  boolT,
  f32T,
  f64T,
  i32T,
  u32T,
  isF64,
  isScalar,
  isVec,
  isVec64,
} from '../../core/ir/types.js';
import { fitsTarget, foldNumericLit, retargetIntLit } from './lit-coerce.js';
import { retargetF64DeclaredLit } from './written-literal.js';
import { holdsDoubles } from './widen-to-double.js';
import { authorTypeText } from './context.js';
import { F32_MAX } from '../../core/f32-max.js';
import { wrapInt } from '../../core/passes/opt/expr-utils.js';
import { noteDemand } from './use-inference.js';

export const SCALAR_CAST: Readonly<Record<string, ShaderType>> = {
  f32: f32T,
  i32: i32T,
  u32: u32T,
  bool: boolT,
  f64: f64T,
};

export function isNumericScalarType(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32';
}

export function literalPeerType(peer: ShaderType): ShaderType {
  if (isVec(peer)) return peer.elem === 'f32' ? f32T : peer.elem === 'i32' ? i32T : u32T;
  return peer;
}

export function retargetLit(expr: Expr, node: Expression, peer: ShaderType): Expr {
  noteDemand(expr, peer);
  if (holdsDoubles(peer)) return retargetF64DeclaredLit(expr, node);
  return retargetIntLit(expr, node, literalPeerType(peer));
}

export function retargetChoiceArm(expr: Expr, node: Expression, peer: ShaderType): Expr {
  return isF64(peer) ? retargetLit(expr, node, peer) : retargetIntLit(expr, node, peer);
}

const BROADCAST_OPS: ReadonlySet<BinOp> = new Set<BinOp>(['+', '-', '*', '/', '%']);

export function broadcastResultType(
  left: ShaderType,
  right: ShaderType,
  bop: BinOp,
): ShaderType | undefined {
  if (!BROADCAST_OPS.has(bop)) return undefined;
  const [vec, other] = isVec(left) || isVec64(left) ? [left, right] : [right, left];
  if (isVec(vec)) return isScalar(other) && other.scalar === vec.elem ? vec : undefined;
  if (isVec64(vec)) {
    return isF64(other) || (isScalar(other) && other.scalar === 'f32') ? vec : undefined;
  }
  return undefined;
}

const VEC_CTOR_SUFFIX: Readonly<Record<string, string>> = { f32: '', i32: 'i', u32: 'u' };

const takesEitherSide = (op: string): boolean => op === 'compare' || BROADCAST_OPS.has(op as BinOp);

function vectorOfDoublesMismatch(
  op: string,
  left: ShaderType,
  right: ShaderType,
): string | undefined {
  const [doubles, other] = isVec64(left) ? [left, right] : [right, left];
  if (!isVec64(doubles) || !(isVec64(other) || isVec(other))) return undefined;
  if (other.n !== doubles.n) return 'Vectors must have the same size.';
  const narrows = doubles === right && !takesEitherSide(op);
  const reason =
    isVec64(other) || other.elem !== 'f32'
      ? 'Vectors must have the same element type'
      : narrows
        ? 'A vector of doubles is not narrowed to a vector of f32'
        : 'A vector of f32 is not widened to a vector of doubles';
  return narrows
    ? `${reason}; convert the value with ${authorTypeText(left)}(x).`
    : `${reason}; convert it with ${authorTypeText(doubles)}(x).`;
}

export function numericMismatch(op: string, left: ShaderType, right: ShaderType): string {
  const lk = typeKey(left);
  const rk = typeKey(right);
  if (lk === rk) return `Type mismatch in ${op}: unexpected same-type mismatch.`;
  const assign = op === 'assign';
  const pair = assign
    ? `${authorTypeText(right)} to ${authorTypeText(left)}`
    : `${authorTypeText(left)} and ${authorTypeText(right)}`;
  const ints = (lk === 'i32' && rk === 'u32') || (lk === 'u32' && rk === 'i32');
  if (ints) {
    return (
      `Type mismatch: cannot ${op} ${pair} — WGSL has no implicit integer conversion. ` +
      (assign
        ? `Cast the value: ${lk}(…), e.g. a = ${lk}(b).`
        : `Cast one side: ${lk}(…) or ${rk}(…), e.g. a + ${lk === 'i32' ? 'i32' : 'u32'}(b).`)
    );
  }
  const float = [lk, rk].find((k) => k === 'f32' || k === 'f64');
  if (float !== undefined && [lk, rk].some((k) => k === 'i32' || k === 'u32')) {
    return (
      `Type mismatch: cannot ${op} ${pair} — no implicit int/float conversion. ` +
      `Cast explicitly: ${float}(intVal) or i32(floatVal) / u32(floatVal).`
    );
  }
  if (isVec(left) && isVec(right)) {
    if (left.n !== right.n) {
      return `Type mismatch: cannot ${op} ${pair}. Vectors must have the same size.`;
    }
    const rebuilt = `vec${left.n}${VEC_CTOR_SUFFIX[left.elem]}(${'xyzw'
      .slice(0, left.n)
      .split('')
      .map((c) => `${left.elem}(b.${c})`)
      .join(', ')})`;
    const example = /^[-+*/%]$/.test(op) ? op : '+';
    return (
      `Type mismatch: cannot ${op} ${pair}. Vectors must have the same element type. ` +
      (assign
        ? `Cast the value per component, e.g. a = ${rebuilt}.`
        : `Cast one side per component, e.g. a ${example} ${rebuilt}.`)
    );
  }
  const doubles = vectorOfDoublesMismatch(op, left, right);
  if (doubles !== undefined) return `Type mismatch: cannot ${op} ${pair}. ${doubles}`;
  const splatted = (t: ShaderType): boolean => isF64(t) || (isScalar(t) && t.scalar === 'f32');
  const vec64 =
    isVec64(left) && splatted(right)
      ? left
      : isVec64(right) && splatted(left) && op === 'compare'
        ? right
        : undefined;
  if (vec64 !== undefined) {
    return (
      `Type mismatch: cannot ${op} ${pair}. ` +
      `A vector of doubles combines with a scalar only through + - * / %; ` +
      `splat the scalar with vec${vec64.n}f64(f64(x)) to get a vector.`
    );
  }
  const [vec, scalar] = isVec(left) ? [left, right] : [right, left];
  if (
    isVec(vec) &&
    isScalar(scalar) &&
    scalar.scalar in VEC_CTOR_SUFFIX &&
    !(assign && vec === right)
  ) {
    const splat = `vec${vec.n}${VEC_CTOR_SUFFIX[vec.elem]}(x)`;
    if (scalar.scalar === vec.elem) {
      return (
        `Type mismatch: cannot ${op} ${pair}. ` +
        `A vector combines with a scalar of its element type only through + - * / %; ` +
        `splat the scalar with ${splat} to get a vector.`
      );
    }
    return (
      `Type mismatch: cannot ${op} ${pair}. A vector takes a scalar of its own element type. ` +
      `Cast the scalar: ${vec.elem}(x).`
    );
  }
  if (isScalar(left) && isScalar(right)) {
    return `Type mismatch: cannot ${op} ${pair}. Types must match, or cast with f32()/i32()/u32().`;
  }
  return `Type mismatch: cannot ${op} ${pair}. Types must match.`;
}

export function lowerScalarCast(
  name: string,
  arg: Expr,
  constOf?: (e: Expr) => number | undefined,
  argNode?: Expression,
  preserveF32Conversion = false,
): Expr | string {
  const type = SCALAR_CAST[name];
  if (!type) return `Unknown scalar cast "${name}".`;
  if (name === 'bool') {
    if (typeKey(arg.type) === 'bool') return arg;
    if (!isNumericScalarType(arg.type) && !isF64(arg.type)) {
      return `bool() takes a numeric scalar, got ${authorTypeText(arg.type)}.`;
    }
    if (arg.op === 'lit' && typeof arg.value === 'number') {
      return { op: 'lit', type: boolT, value: arg.value !== 0 };
    }
    return {
      op: 'compare',
      type: boolT,
      cop: '!=',
      a: arg,
      b: { op: 'lit', type: arg.type, value: 0 },
    };
  }
  if (name === 'f64' && isF64(arg.type)) return arg;
  if (arg.type.kind !== 'scalar' && arg.type.kind !== 'f64') {
    const width = arg.type.kind === 'vec' || arg.type.kind === 'vec64' ? arg.type.n : undefined;
    const suffix = name === 'f64' ? 'f64' : (VEC_CTOR_SUFFIX[name] ?? '');
    return (
      `${name}() takes a scalar; got ${authorTypeText(arg.type)}.` +
      (width === undefined
        ? ''
        : ` A vector is converted component-wise by its own constructor, ` +
          `e.g. vec${width}${suffix}(v).`)
    );
  }
  if (name === 'f64') {
    const written = argNode === undefined ? arg : retargetF64DeclaredLit(arg, argNode);
    if (isF64(written.type)) return written;
    if (arg.op === 'lit' && typeof arg.value === 'number') {
      const value = typeKey(arg.type) === 'f32' ? Math.fround(arg.value) : arg.value;
      return { op: 'lit', type: f64T, value };
    }
    return { op: 'call', type: f64T, fn: 'f64', args: [arg] };
  }
  const lit = preserveF32Conversion ? arg : foldNumericLit(arg);
  const litValue = lit.op === 'lit' && typeof lit.value === 'number' ? lit.value : undefined;
  const v = litValue ?? constOf?.(arg);
  if (v !== undefined) {
    if (name !== 'f32' && !Number.isFinite(v)) return `${name}() needs a finite number.`;
    if (name !== 'f32') {
      const truncated = Math.trunc(v) + 0;
      const fromInteger = typeKey(lit.type) === 'i32' || typeKey(lit.type) === 'u32';
      if (fromInteger) {
        return litValue === undefined
          ? { op: 'call', type, fn: name, args: [arg] }
          : { op: 'lit', type, value: wrapInt(truncated, typeKey(type) === 'u32' ? 'u32' : 'i32') };
      }
      if (!fitsTarget(truncated, type)) {
        const unsigned = typeKey(type) === 'u32';
        const bounds = unsigned ? '0., 4294967295.' : '-2147483648., 2147483647.';
        return (
          `${name}(${String(v)}) is out of range: ${unsigned ? 'a' : 'an'} ${authorTypeText(type)} ` +
          `holds ${unsigned ? '0 to 4294967295' : '-2147483648 to 2147483647'}, and the two ` +
          `targets compute different values for a float that does not. Measured: u32(-1.) is ` +
          `0 on WGSL and 4294967295 on GLSL ES 3.00, and u32(4.3e9) is 4294967295 there and ` +
          `5032960 here. Clamp it first if you want one answer, e.g. ` +
          `${name}(clamp(x, ${bounds})).`
        );
      }
      if (litValue !== undefined) return { op: 'lit', type, value: truncated };
    } else if (litValue !== undefined && !preserveF32Conversion && Math.abs(v) <= F32_MAX) {
      return { op: 'lit', type: f32T, value: v };
    }
  }
  return { op: 'call', type, fn: name, args: [arg] };
}
