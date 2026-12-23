import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';

export type LengthScalar = 'i32' | 'u32' | 'f32';

type LengthAs = (scalar: LengthScalar) => Expr;

const lengths = new WeakMap<Expr, LengthAs>();

export function lengthRead(as: LengthAs): Expr {
  const read = as('i32');
  lengths.set(read, as);
  return read;
}

const LENGTH_ARITHMETIC: ReadonlySet<string> = new Set(['+', '-', '*']);

export function retargetLength(expr: Expr, target: ShaderType): Expr {
  if (target.kind !== 'scalar' || (target.scalar !== 'u32' && target.scalar !== 'f32')) return expr;
  return lengthAs(expr, target.scalar) ?? expr;
}

export const retargetLengthArithmetic = (expr: Expr, target: ShaderType): Expr =>
  holdsLength(expr) && target.kind === 'scalar' && target.scalar === 'u32'
    ? (arithmeticAsU32(expr, target) ?? expr)
    : expr;

const lengthAs = (expr: Expr, scalar: LengthScalar): Expr | undefined =>
  lengths.get(expr)?.(scalar);

const holdsLength = (expr: Expr): boolean =>
  expr.op === 'binop'
    ? holdsLength(expr.a) || holdsLength(expr.b)
    : expr.op !== 'lit' && lengths.has(expr);

const staysPositive = (length: Expr, less: Expr): boolean =>
  lengths.has(length) && less.op === 'lit' && Number(less.value) <= 1;

function arithmeticAsU32(expr: Expr, type: ShaderType): Expr | undefined {
  if (expr.op === 'lit') {
    return typeof expr.value === 'number' && expr.value >= 0 ? { ...expr, type } : undefined;
  }
  if (expr.op !== 'binop' || !LENGTH_ARITHMETIC.has(expr.bop)) return lengthAs(expr, 'u32');
  if (expr.bop === '-' && !staysPositive(expr.a, expr.b)) return undefined;
  const a = arithmeticAsU32(expr.a, type);
  const b = arithmeticAsU32(expr.b, type);
  return a === undefined || b === undefined ? undefined : { ...expr, type, a, b };
}
