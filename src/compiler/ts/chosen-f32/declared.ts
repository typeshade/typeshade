import ts from 'typescript';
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

export function statesNoGpuType(type: ts.TypeNode | undefined): boolean {
  if (type === undefined || type.kind === ts.SyntaxKind.NumberKeyword) return true;
  if (ts.isArrayTypeNode(type)) return statesNoGpuType(type.elementType);
  if (ts.isTupleTypeNode(type)) return type.elements.every(statesNoGpuType);
  return ts.isTypeOperatorNode(type) && statesNoGpuType(type.type);
}

function bareOf(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
    ? bareOf(node.expression)
    : node;
}

function callsBuiltin(node: ts.CallExpression, scope: LoweringScope): boolean {
  const callee = bareOf(node.expression);
  if (ts.isIdentifier(callee)) {
    const named = scope.resolveCallee(callee.text) ?? scope.resolve(callee.text);
    return named === undefined && !STATED_TYPE.test(callee.text);
  }
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === 'Math' &&
    callee.name.text !== 'fround' &&
    scope.resolve('Math') === undefined
  );
}

function writesOnlyIntegers(written: ts.Expression, scope: LoweringScope): boolean {
  const node = bareOf(written);
  const next = (at: ts.Expression): boolean => writesOnlyIntegers(at, scope);
  if (ts.isPrefixUnaryExpression(node)) return next(node.operand);
  if (ts.isBinaryExpression(node)) return next(node.left) && next(node.right);
  if (ts.isConditionalExpression(node)) {
    const arms = [node.whenTrue, node.whenFalse].filter((arm) => absentLiteral(arm) === undefined);
    return arms.length > 0 && arms.every(next);
  }
  if (ts.isCallExpression(node))
    return callsBuiltin(node, scope) && node.arguments.length > 0 && node.arguments.every(next);
  return ts.isNumericLiteral(node) ? isIntegerWritten(node) : isIntegerWrittenRead(node);
}

export function untypedOrigin(
  value: Expr,
  written: ts.Expression,
  scope: LoweringScope,
): F32Origin {
  if (!holdsF32(value.type)) return 'authored';
  const origin = f32OriginOf(value, scope);
  if (origin !== 'number') return origin;
  return writesOnlyIntegers(written, scope) ? 'chosen' : 'authored';
}

export function markUntypedList(
  list: Expr,
  elements: readonly ts.Expression[],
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
  written: ts.Expression,
  scope: LoweringScope,
): void {
  const bare = bareOf(written);
  if (ts.isArrayLiteralExpression(bare)) markUntypedList(value, bare.elements, scope);
  if (untypedOrigin(value, written, scope) === 'chosen') markChosenBinding(binding);
}
