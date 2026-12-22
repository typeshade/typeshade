import ts from 'typescript';
import type { Expr } from '../../core/ir/nodes.js';
import { scalarBin } from '../../core/scalar-arith.js';

const isFloatConversion = (n: ts.Node): boolean =>
  ts.isCallExpression(n) &&
  ((ts.isIdentifier(n.expression) && n.expression.text === 'f32') ||
    (ts.isPropertyAccessExpression(n.expression) && n.expression.getText() === 'Math.fround'));

function convertsToFloat(n: ts.Node): boolean {
  return (
    isFloatConversion(n) || ts.forEachChild(n, (c) => convertsToFloat(c) || undefined) === true
  );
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

export function valueReadByInteger(value: number, arg: Expr, node?: ts.Expression): number {
  if (node === undefined || !convertsToFloat(node)) return value;
  return roundedFloatValue(arg) ?? Math.fround(value);
}
