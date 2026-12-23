// Implements: Rule 5.2, Rule 5.3 (docs/language-design.md; traced in reqs/).

import { logicalTypeKey as typeKey } from './optional.js';
import type { Expression } from 'typescript/ast';
import { isCallExpression, isParenthesizedExpression } from 'typescript/ast/is';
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
import { foldedTree } from './fold-numeric-lit.js';
import { authorTypeText } from './context.js';
import { wrapInt } from '../../core/passes/opt/expr-utils.js';
import { abstractLiteralOf, noteF64Read } from './abstract-const.js';
import { noteDemand } from './use-inference.js';
import { convertedValue } from './rounded-float-lit.js';
import { typedFloatLit, withWrittenValue, writtenValueOf } from './typed-float-lit.js';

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

function stripParens(node: Expression): Expression {
  return isParenthesizedExpression(node) ? stripParens(node.expression) : node;
}

export function retargetLit(expr: Expr, node: Expression, peer: ShaderType): Expr {
  noteDemand(expr, peer);
  if (isF64(peer) || isVec64(peer)) return retargetF64Lit(expr, node);
  return retargetIntLit(expr, node, literalPeerType(peer));
}

function retargetF64Lit(expr: Expr, node: Expression): Expr {
  const abstract = abstractLiteralOf(expr);
  if (abstract !== undefined) {
    const lifted = retargetF64Lit(abstract, node);
    if (lifted.op !== 'lit' || !isF64(lifted.type)) return expr;
    noteF64Read(node, lifted.type);
    return lifted;
  }
  const folded = foldNumericLit(expr);
  if (folded.op !== 'lit' || typeof folded.value !== 'number') return folded;
  if (typeKey(folded.type) !== 'f32') return folded;
  if (isCallExpression(stripParens(node))) return folded;
  return { op: 'lit', type: f64T, value: folded.value };
}

const BROADCAST_OPS: ReadonlySet<BinOp> = new Set<BinOp>(['+', '-', '*', '/', '%']);

export function f64WidenResultType(
  left: ShaderType,
  right: ShaderType,
  bop: BinOp,
): ShaderType | undefined {
  if (!BROADCAST_OPS.has(bop) || bop === '%') return undefined;
  if (!isF64(left) && !isF64(right)) return undefined;
  const other = isF64(left) ? right : left;
  return isScalar(other) && other.scalar === 'f32' ? f64T : undefined;
}

export function broadcastResultType(
  left: ShaderType,
  right: ShaderType,
  bop: BinOp,
): ShaderType | undefined {
  if (!BROADCAST_OPS.has(bop)) return undefined;
  const [vec, other] = isVec(left) || isVec64(left) ? [left, right] : [right, left];
  if (isVec(vec)) return isScalar(other) && other.scalar === vec.elem ? vec : undefined;
  if (isVec64(vec)) {
    if (bop === '%') return undefined;
    return isF64(other) || (isScalar(other) && other.scalar === 'f32') ? vec : undefined;
  }
  return undefined;
}

const VEC_CTOR_SUFFIX: Readonly<Record<string, string>> = { f32: '', i32: 'i', u32: 'u' };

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
  if (
    (lk === 'f32' && (rk === 'i32' || rk === 'u32')) ||
    (rk === 'f32' && (lk === 'i32' || lk === 'u32'))
  ) {
    return (
      `Type mismatch: cannot ${op} ${pair} — no implicit int/float conversion. ` +
      `Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`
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
  if ((op === '%' || op === '%=') && (isVec64(left) || isVec64(right))) {
    return (
      `Type mismatch: cannot ${op} ${pair}. % has no f64 emulation; ` +
      `a vec64 takes a scalar only through + - * /.`
    );
  }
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
      `A vector of doubles combines with a scalar only through + - * /; ` +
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
    if (!isNumericScalarType(arg.type)) {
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
  if (name === 'f64') {
    if (isF64(arg.type)) return arg;
    const lit = typeKey(arg.type) === 'f32' ? foldNumericLit(arg) : arg;
    if (lit.op === 'lit' && typeof lit.value === 'number') {
      const narrowed =
        typeKey(lit.type) === 'f32' &&
        argNode !== undefined &&
        isCallExpression(stripParens(argNode));
      const value = narrowed ? Math.fround(lit.value) : lit.value;
      return withWrittenValue({ op: 'lit', type: f64T, value }, writtenValueOf(lit, value));
    }
    if (typeKey(arg.type) !== 'f32') {
      return `f64() widens an f32, got ${authorTypeText(arg.type)}. Cast to f32 first, e.g. f64(f32(x)).`;
    }
    return { op: 'call', type: f64T, fn: 'f64', args: [arg] };
  }
  if ((name === 'i32' || name === 'u32') && (isF64(arg.type) || isVec64(arg.type))) {
    return (
      `${name}() has no emulated-double form, got ${authorTypeText(arg.type)}. A double narrows to ` +
      `f32 first, so write ${name}(f32(x)).`
    );
  }
  if (arg.type.kind !== 'scalar' && arg.type.kind !== 'f64') {
    const width = arg.type.kind === 'vec' || arg.type.kind === 'vec64' ? arg.type.n : undefined;
    return (
      `${name}() takes a scalar; got ${authorTypeText(arg.type)}.` +
      (width === undefined
        ? ''
        : ` A vector is converted component-wise by its own constructor, ` +
          `e.g. vec${width}${VEC_CTOR_SUFFIX[name] ?? ''}(v).`)
    );
  }
  const fold = typeKey(arg.type) === 'f32' ? foldedTree : foldNumericLit;
  const lit = preserveF32Conversion ? arg : fold(arg);
  const litValue = lit.op === 'lit' && typeof lit.value === 'number' ? lit.value : undefined;
  const v = litValue ?? constOf?.(arg);
  const written = litValue === undefined ? NaN : writtenValueOf(lit, litValue);
  if (v !== undefined) {
    if (name !== 'f32' && !Number.isFinite(v)) return `${name}() needs a finite number.`;
    if (name !== 'f32') {
      const truncated = Math.trunc(v) + 0;
      const fromInteger = typeKey(lit.type) === 'i32' || typeKey(lit.type) === 'u32';
      if (fromInteger) {
        if (litValue === undefined) return { op: 'call', type, fn: name, args: [arg] };
        const int = typeKey(type) === 'u32' ? 'u32' : 'i32';
        const value = wrapInt(truncated, int);
        return withWrittenValue({ op: 'lit', type, value }, wrapInt(Math.trunc(written), int));
      }
      const rounds = litValue !== undefined && fitsTarget(truncated, type);
      const read = rounds ? convertedValue(v, arg, argNode) : v;
      const held = Math.trunc(read) + 0;
      if (!fitsTarget(held, type)) {
        const unsigned = typeKey(type) === 'u32';
        const bounds = unsigned ? '0., 4294967295.' : '-2147483648., 2147483647.';
        return (
          `${name}(${String(read)}) is out of range: ${unsigned ? 'a' : 'an'} ${authorTypeText(type)} ` +
          `holds ${unsigned ? '0 to 4294967295' : '-2147483648 to 2147483647'}, and the two ` +
          `targets compute different values for a float that does not. Measured: u32(-1.) is ` +
          `0 on WGSL and 4294967295 on GLSL ES 3.00, and u32(4.3e9) is 4294967295 there and ` +
          `5032960 here. Clamp it first if you want one answer, e.g. ` +
          `${name}(clamp(x, ${bounds})).`
        );
      }
      if (litValue !== undefined) {
        const whole = Math.trunc(written) + 0;
        const known = fitsTarget(whole, type) ? whole : held;
        return withWrittenValue({ op: 'lit', type, value: held }, known);
      }
    } else if (litValue !== undefined && !preserveF32Conversion) {
      return typedFloatLit({ op: 'lit', type: f32T, value: v }, Math.fround(written));
    }
  }
  return { op: 'call', type, fn: name, args: [arg] };
}
