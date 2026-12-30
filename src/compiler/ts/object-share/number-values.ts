import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isLiteralExpression,
  isNumericLiteral,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { bare } from '../object-reference/places.js';

const isBetween = (e: BinaryExpression, from: SyntaxKind): boolean =>
  e.operatorToken.kind >= from && e.operatorToken.kind <= SyntaxKind.CaretToken;

export function isNumber(value: Expression): boolean {
  const e = bare(value);
  return (
    isLiteralExpression(e) ||
    isPrefixUnaryExpression(e) ||
    (isBinaryExpression(e) && isBetween(e, SyntaxKind.LessThanToken))
  );
}

export function isArithmetic(value: Expression): boolean {
  const e = bare(value);
  return (
    isNumericLiteral(e) ||
    (isPrefixUnaryExpression(e) && e.operator !== SyntaxKind.ExclamationToken) ||
    (isBinaryExpression(e) && isBetween(e, SyntaxKind.PlusToken))
  );
}
