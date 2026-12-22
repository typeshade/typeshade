import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import { isIntegerWrittenRead } from '../abstract-const.js';
import type { LoweringScope } from '../context.js';
import type { Binding } from '../binding-model.js';
import { isIntegerWritten } from '../integer-written.js';
import { STATED_TYPE } from '../stated-type.js';
import {
  f32OriginOf,
  holdsF32,
  markChosenBinding,
  settleF32Origin,
  together,
  type F32Origin,
} from './origin.js';

export function writesOnlyIntegers(node: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(node)) return writesOnlyIntegers(node.expression);
  if (ts.isPrefixUnaryExpression(node)) return writesOnlyIntegers(node.operand);
  if (ts.isBinaryExpression(node))
    return writesOnlyIntegers(node.left) && writesOnlyIntegers(node.right);
  if (ts.isConditionalExpression(node))
    return writesOnlyIntegers(node.whenTrue) && writesOnlyIntegers(node.whenFalse);
  if (ts.isCallExpression(node)) {
    const stated = ts.isIdentifier(node.expression) && STATED_TYPE.test(node.expression.text);
    return !stated && node.arguments.length > 0 && node.arguments.every(writesOnlyIntegers);
  }
  return ts.isNumericLiteral(node) ? isIntegerWritten(node) : isIntegerWrittenRead(node);
}

export function untypedOrigin(
  value: Expr,
  written: ts.Expression,
  scope: LoweringScope,
): F32Origin {
  if (!holdsF32(value.type)) return 'authored';
  const origin = f32OriginOf(value, scope);
  return origin === 'number' && writesOnlyIntegers(written) ? 'chosen' : origin;
}

export function markUntypedList(
  list: Expr,
  elements: readonly ts.Expression[],
  scope: LoweringScope,
): Expr {
  if (list.op !== 'construct' || !holdsF32(list.type)) return list;
  const origin = together(list.args.map((arg) => f32OriginOf(arg, scope)));
  const integers = origin === 'number' && elements.every(writesOnlyIntegers);
  return settleF32Origin(list, integers ? 'chosen' : origin);
}

export function markUntypedBinding(
  binding: Binding | undefined,
  value: Expr,
  written: ts.Expression,
  scope: LoweringScope,
): void {
  if (untypedOrigin(value, written, scope) === 'chosen') markChosenBinding(binding);
}
