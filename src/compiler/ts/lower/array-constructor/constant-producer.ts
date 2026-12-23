import { SyntaxKind } from 'typescript/ast';
import type { ArrowFunction, Expression, FunctionExpression } from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isCallExpression,
  isIdentifier,
  isNumericLiteral,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { writtenConversion } from '../../abstract-const/written-conversion.js';
import { unparenthesized } from './form.js';

const LARGEST_WRITTEN_OUT = 256;

function isWrittenNumber(e: Expression): boolean {
  const x = unparenthesized(e);
  if (isPrefixUnaryExpression(x))
    return x.operator === SyntaxKind.MinusToken && isWrittenNumber(x.operand);
  return isNumericLiteral(x);
}

const isWrittenConversion = (e: Expression): boolean =>
  isCallExpression(e) &&
  e.typeArguments === undefined &&
  writtenConversion(e) &&
  e.arguments.every((a) => isWrittenNumber(a) || isWrittenConversion(unparenthesized(a)));

export function producedConstant(
  fn: ArrowFunction | FunctionExpression,
  n: number,
): Expression | undefined {
  if (n > LARGEST_WRITTEN_OUT || !isArrowFunction(fn) || isBlock(fn.body)) return undefined;
  if (fn.type !== undefined) return undefined;
  if (!fn.parameters.every((p) => isIdentifier(p.name) && p.initializer === undefined)) {
    return undefined;
  }
  const value = unparenthesized(fn.body);
  return isWrittenConversion(value) ? value : undefined;
}
