import { f32T, f64T, isF64, isVec, isVec64, type ShaderType } from '../../core/ir/types.js';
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

function takes(op: string, left: ShaderType, right: ShaderType): boolean {
  const operator = arithmeticOf(op);
  if (operator === undefined) {
    return typeKey(left) === typeKey(right) && (op !== 'compare' || left.kind !== 'mat');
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
  return doubles === right && !takesEitherSide(op)
    ? `${reason}; convert the value with ${authorTypeText(left)}(x).`
    : `${reason}; convert it with ${authorTypeText(doubles)}(x).`;
}

const NOUNS = { mat: 'matrix', vec: 'vector', vec64: 'vector' } as const;

export function mixedPrecisionMismatch(
  op: string,
  left: ShaderType,
  right: ShaderType,
): string | undefined {
  const vectors = vectorPairMismatch(op, left, right);
  if (vectors !== undefined) return vectors;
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
