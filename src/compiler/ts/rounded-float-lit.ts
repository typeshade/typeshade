import type { Expression, Node } from 'typescript/ast';
import { isCallExpression, isPropertyAccessExpression } from 'typescript/ast/is';
import type { Expr } from '../../core/ir/nodes.js';
import { foldsInDoubles } from './typed-float-lit.js';
import { callsConstructor } from './abstract-const/constructor-callee.js';
import { doubleValue, writtenConstant } from './double-value.js';

const isFloatConversion = (n: Node): boolean =>
  callsConstructor(n, /^f32$/) ||
  (isCallExpression(n) &&
    isPropertyAccessExpression(n.expression) &&
    n.expression.getText() === 'Math.fround');

const conversions = new WeakMap<Node, boolean>();

export function convertsToFloat(n: Node): boolean {
  const known = conversions.get(n);
  if (known !== undefined) return known;
  const converts =
    isFloatConversion(n) || n.forEachChild((c) => convertsToFloat(c) || undefined) === true;
  conversions.set(n, converts);
  return converts;
}

export function convertedValue(value: number, arg: Expr, node?: Expression): number {
  if (foldsInDoubles() || node === undefined || !convertsToFloat(node)) return value;
  const read = doubleValue(arg, writtenConstant);
  return typeof read === 'number' ? read : Math.fround(value);
}
