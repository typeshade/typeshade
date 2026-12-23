import {
  f32T,
  f64T,
  isF64,
  isMat64,
  isScalar,
  isVec,
  isVec64,
  type ShaderType,
} from '../../core/ir/types.js';
import { authorTypeText } from './context.js';
import { arithmeticOf, operatorType } from './operand-types.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { holdsDoubles } from './widen-to-double.js';

export const takesEitherSide = (op: string): boolean => op === 'compare' || arithmeticOf(op) === op;

function inDoubles(t: ShaderType): ShaderType | undefined {
  if (typeKey(t) === 'f32') return f64T;
  if (isVec(t)) return t.elem === 'f32' ? { kind: 'vec64', n: t.n } : undefined;
  return t.kind === 'mat' && t.cols === t.rows ? { ...t, elem: 'f64' } : undefined;
}

function inSingles(t: ShaderType): ShaderType | undefined {
  if (isF64(t)) return f32T;
  if (isVec64(t)) return { kind: 'vec', n: t.n, elem: 'f32' };
  return t.kind === 'mat' ? { ...t, elem: 'f32' } : undefined;
}

const refusesMatrices = (op: string): boolean => op === 'compare' || op === 'bitwise';

function takes(op: string, left: ShaderType, right: ShaderType): boolean {
  const operator = arithmeticOf(op);
  if (operator === undefined) {
    return typeKey(left) === typeKey(right) && (left.kind !== 'mat' || !refusesMatrices(op));
  }
  const result = operatorType(operator, left, right);
  return result !== undefined && (operator === op || typeKey(result) === typeKey(left));
}

function vectorPairMismatch(op: string, left: ShaderType, right: ShaderType): string | undefined {
  const [doubles, other] = isVec64(left) ? [left, right] : [right, left];
  if (!isVec64(doubles) || !(isVec64(other) || isVec(other))) return undefined;
  if (other.n !== doubles.n) return 'Vectors must have the same size.';
  if (isVec64(other) || other.elem === 'f32') return undefined;
  const reason = 'Vectors must have the same element type';
  if (doubles === left || takesEitherSide(op)) {
    return `${reason}; convert it with ${authorTypeText(doubles)}(x).`;
  }
  return other.elem === 'bool' && arithmeticOf(op) !== undefined
    ? `${reason}.`
    : `${reason}; convert the value with ${authorTypeText(left)}(x).`;
}

const isNumber = (t: ShaderType): boolean => isF64(t) || (isScalar(t) && t.scalar !== 'bool');

function matrixPairMismatch(op: string, left: ShaderType, right: ShaderType): string | undefined {
  const [matrix, other] = isMat64(left) ? [left, right] : [right, left];
  if (!isMat64(matrix) || (other === left && !takesEitherSide(op))) return undefined;
  const to: ShaderType | undefined = isVec(other)
    ? { kind: 'vec64', n: other.n }
    : isNumber(other)
      ? f64T
      : undefined;
  if (to === undefined) return undefined;
  if (!takes(op, other === left ? to : left, other === right ? to : right)) return undefined;
  const call = `${authorTypeText(to)}(x)`;
  return isVec(other)
    ? `A matrix of doubles takes a vector of doubles; convert it with ${call}.`
    : `A matrix takes a scalar of its own element type. Cast the scalar: ${call}.`;
}

function lanePairMismatch(op: string, left: ShaderType, right: ShaderType): string | undefined {
  const [vector, lane] = isVec(left) || isVec64(left) ? [left, right] : [right, left];
  if (vector === right && !takesEitherSide(op)) return undefined;
  const own = isVec64(vector) ? 'f64' : isVec(vector) && isF64(lane) ? vector.elem : 'bool';
  if (!isNumber(lane) || own === 'bool') return undefined;
  const cast = `${own}(x)`;
  if (arithmeticOf(op) !== undefined) {
    return `A vector takes a scalar of its own element type. Cast the scalar: ${cast}.`;
  }
  return (
    `A vector ${isVec64(vector) ? 'of doubles ' : ''}combines with a scalar only through ` +
    `+ - * / %; splat the scalar with ${authorTypeText(vector)}(${cast}) to get a vector.`
  );
}

const NOUNS = { mat: 'matrix', vec: 'vector', vec64: 'vector' } as const;

function precisionMismatch(op: string, left: ShaderType, right: ShaderType): string | undefined {
  if (holdsDoubles(left) === holdsDoubles(right)) return undefined;
  const narrows = holdsDoubles(right) && !takesEitherSide(op);
  const from = narrows || holdsDoubles(left) ? right : left;
  const to = narrows ? inSingles(from) : inDoubles(from);
  if (to === undefined) return undefined;
  if (!takes(op, from === left ? to : left, from === right ? to : right)) return undefined;
  const call = `${authorTypeText(to)}(x)`;
  const noun = NOUNS[from.kind as keyof typeof NOUNS] as string | undefined;
  if (noun === undefined) {
    return narrows
      ? `A double is not narrowed to an f32; convert the value with ${call}.`
      : `An f32 is not widened here; convert it with ${call}.`;
  }
  return narrows
    ? `A ${noun} of doubles is not narrowed to a ${noun} of f32; convert the value with ${call}.`
    : `A ${noun} of f32 is not widened to a ${noun} of doubles; convert it with ${call}.`;
}

export function scalarCasts(op: string, left: ShaderType, right: ShaderType): string {
  if (typeKey(left) !== 'bool' || takesEitherSide(op)) {
    return `Types must match, or cast with ${isF64(left) || isF64(right) ? 'f64' : 'f32'}()/i32()/u32().`;
  }
  return arithmeticOf(op) === undefined
    ? 'Types must match, or cast with bool().'
    : 'Types must match.';
}

export function mixedPrecisionMismatch(
  op: string,
  left: ShaderType,
  right: ShaderType,
): string | undefined {
  return (
    vectorPairMismatch(op, left, right) ??
    precisionMismatch(op, left, right) ??
    matrixPairMismatch(op, left, right) ??
    lanePairMismatch(op, left, right)
  );
}
