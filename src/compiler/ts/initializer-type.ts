import { ts } from './api/index.js';
import { boolT, f32T, structT } from '../../core/ir/types.js';
import { lookupTypeName } from './type-map.js';
import { newInstanceName } from './generic-structs.js';
import { constructedArrayType } from './lower/array-constructor/field-type.js';
import { isArrayConstructorExpression as isArrayConstructor } from './lower/array-constructor/form.js';

export function initializerType(init: ts.Expression, sourceFile: ts.SourceFile) {
  let e = init;
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  if (
    ts.isPrefixUnaryExpression(e) &&
    (e.operator === ts.SyntaxKind.MinusToken || e.operator === ts.SyntaxKind.PlusToken)
  ) {
    e = e.operand;
  }
  if (ts.isNumericLiteral(e)) return f32T;
  if (e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword) return boolT;
  if (isArrayConstructor(e)) return constructedArrayType(e, sourceFile, initializerType);
  if (ts.isNewExpression(e) && ts.isIdentifier(e.expression)) {
    return structT(newInstanceName(e, e.expression.text, sourceFile) ?? e.expression.text);
  }
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.typeArguments === undefined) {
    return lookupTypeName(e.expression.text);
  }
  return undefined;
}
