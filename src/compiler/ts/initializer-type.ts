import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isNewExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { boolT, f32T, structT } from '../../core/ir/types.js';
import { lookupTypeName } from './type-map.js';
import { writtenInstanceName } from './generic-structs.js';
import { constructedArrayType } from './lower/array-constructor/field-type.js';
import { isArrayConstructorExpression as isArrayConstructor } from './lower/array-constructor/form.js';
import { constructorCallee } from './abstract-const/constructor-callee.js';

export function initializerType(init: Expression, sourceFile: SourceFile) {
  let e = init;
  while (isParenthesizedExpression(e)) e = e.expression;
  if (
    isPrefixUnaryExpression(e) &&
    (e.operator === SyntaxKind.MinusToken || e.operator === SyntaxKind.PlusToken)
  ) {
    e = e.operand;
  }
  if (isNumericLiteral(e)) return f32T;
  if (e.kind === SyntaxKind.TrueKeyword || e.kind === SyntaxKind.FalseKeyword) return boolT;
  if (isArrayConstructor(e)) return constructedArrayType(e, sourceFile, initializerType);
  if (isNewExpression(e) && isIdentifier(e.expression)) {
    return structT(writtenInstanceName(e, sourceFile) ?? e.expression.text);
  }
  if (isCallExpression(e) && e.typeArguments === undefined) {
    return lookupTypeName(constructorCallee(e) ?? '');
  }
  return undefined;
}
