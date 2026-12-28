import type { CallExpression, Expression } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isNonNullExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isTypeAssertion,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { isIntegerWrittenRead } from '../abstract-const.js';
import type { LoweringScope } from '../context.js';
import type { Binding } from '../binding-model.js';
import { absentLiteral } from '../optional.js';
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

function bareOf(node: Expression): Expression {
  return isParenthesizedExpression(node) ||
    isAsExpression(node) ||
    isTypeAssertion(node) ||
    isSatisfiesExpression(node) ||
    isNonNullExpression(node)
    ? bareOf(node.expression)
    : node;
}

function callsBuiltin(node: CallExpression, scope: LoweringScope): boolean {
  const callee = bareOf(node.expression);
  if (isIdentifier(callee)) {
    const named = scope.resolveCallee(callee.text) ?? scope.resolve(callee.text);
    return named === undefined && !STATED_TYPE.test(callee.text);
  }
  return (
    isPropertyAccessExpression(callee) &&
    isIdentifier(callee.expression) &&
    callee.expression.text === 'Math' &&
    callee.name.text !== 'fround' &&
    scope.resolve('Math') === undefined
  );
}

function writesOnlyIntegers(written: Expression, scope: LoweringScope): boolean {
  const node = bareOf(written);
  const next = (at: Expression): boolean => writesOnlyIntegers(at, scope);
  if (isPrefixUnaryExpression(node)) return next(node.operand);
  if (isBinaryExpression(node)) return next(node.left) && next(node.right);
  if (isConditionalExpression(node)) {
    const arms = [node.whenTrue, node.whenFalse].filter((arm) => absentLiteral(arm) === undefined);
    return arms.length > 0 && arms.every(next);
  }
  if (isCallExpression(node))
    return callsBuiltin(node, scope) && node.arguments.length > 0 && node.arguments.every(next);
  return isNumericLiteral(node) ? isIntegerWritten(node) : isIntegerWrittenRead(node);
}

export function untypedOrigin(value: Expr, written: Expression, scope: LoweringScope): F32Origin {
  if (!holdsF32(value.type)) return 'authored';
  const origin = f32OriginOf(value, scope);
  if (origin !== 'number') return origin;
  return writesOnlyIntegers(written, scope) ? 'chosen' : 'authored';
}

export function markUntypedList(
  list: Expr,
  elements: readonly Expression[],
  scope: LoweringScope,
): Expr {
  if (list.op !== 'construct' || !holdsF32(list.type)) return list;
  const origin = together(list.args.map((arg) => f32OriginOf(arg, scope)));
  const integers =
    origin === 'number' && elements.every((element) => writesOnlyIntegers(element, scope));
  return settleF32Origin(list, integers ? 'chosen' : origin);
}

export function markUntypedBinding(
  binding: Binding | undefined,
  value: Expr,
  written: Expression,
  scope: LoweringScope,
): void {
  const bare = bareOf(written);
  if (isArrayLiteralExpression(bare)) markUntypedList(value, bare.elements, scope);
  if (untypedOrigin(value, written, scope) === 'chosen') markChosenBinding(binding);
}
