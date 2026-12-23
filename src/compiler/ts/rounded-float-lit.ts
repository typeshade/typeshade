import type { Expression, Node } from 'typescript/ast';
import { isCallExpression, isPropertyAccessExpression } from 'typescript/ast/is';
import type { Expr } from '../../core/ir/nodes.js';
import { scalarBin } from '../../core/scalar-arith.js';
import { foldsInDoubles } from './typed-float-lit.js';
import { callsConstructor } from './abstract-const/constructor-callee.js';

const isFloatConversion = (n: Node): boolean =>
  callsConstructor(n, /^f32$/) ||
  (isCallExpression(n) &&
    isPropertyAccessExpression(n.expression) &&
    n.expression.getText() === 'Math.fround');

function convertsToFloat(n: Node): boolean {
  return isFloatConversion(n) || n.forEachChild((c) => convertsToFloat(c) || undefined) === true;
}

function roundedFloatValue(expr: Expr): number | undefined {
  if (expr.op === 'lit') {
    return typeof expr.value === 'number' ? Math.fround(expr.value) : undefined;
  }
  if (expr.op === 'unop') {
    const x = roundedFloatValue(expr.a);
    return x === undefined ? undefined : -x;
  }
  if (expr.op !== 'binop') return undefined;
  const [a, b] = [roundedFloatValue(expr.a), roundedFloatValue(expr.b)];
  return a === undefined || b === undefined ? undefined : Math.fround(scalarBin(expr.bop, a, b));
}

export function convertedValue(value: number, arg: Expr, node?: Expression): number {
  if (foldsInDoubles() || node === undefined || !convertsToFloat(node)) return value;
  return roundedFloatValue(arg) ?? Math.fround(value);
}
