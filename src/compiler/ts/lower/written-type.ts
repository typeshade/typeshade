import { ts } from '../api/index.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { hasNoWrittenType } from '../abstract-const.js';
import { isIntegerSelection, isIntegerWrittenValue } from '../integer-literal-tree.js';
import { untypedListOf } from './expression-array/untyped-list.js';
import { isIntegerWritten } from '../integer-written.js';

const namesAbstractInteger =
  (scope: LoweringScope) =>
  (id: ts.Identifier): boolean =>
    scope.resolve(id.text)?.abstract?.integerWritten === true;

export function writtenIntegerTree(node: ts.Expression, scope: LoweringScope): boolean {
  return isIntegerWrittenValue(node, namesAbstractInteger(scope));
}

export function writtenIntegerSelection(node: ts.Expression, scope: LoweringScope): boolean {
  return isIntegerSelection(node, namesAbstractInteger(scope));
}

export function writtenTypeOf(
  decl: ts.VariableDeclaration | ts.PropertyDeclaration,
  sourceFile: ts.SourceFile,
): ts.TypeNode | undefined {
  const projectedList =
    decl.type !== undefined &&
    decl.initializer !== undefined &&
    untypedListOf(decl.initializer, true) !== undefined &&
    hasNoWrittenType(decl, sourceFile);
  if (projectedList || decl.type?.kind === ts.SyntaxKind.NumberKeyword) return undefined;
  return decl.type;
}

export function writesFloatLiteral(node: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(node)) return writesFloatLiteral(node.expression);
  if (ts.isPrefixUnaryExpression(node)) return writesFloatLiteral(node.operand);
  if (ts.isBinaryExpression(node)) {
    return writesFloatLiteral(node.left) || writesFloatLiteral(node.right);
  }
  return ts.isNumericLiteral(node) && !isIntegerWritten(node);
}

export function takesIntLiteral(
  folded: Expr,
  node: ts.Expression,
): folded is Expr & { readonly op: 'lit'; readonly value: number } {
  return (
    folded.op === 'lit' &&
    typeof folded.value === 'number' &&
    Number.isInteger(folded.value) &&
    !writesFloatLiteral(node)
  );
}
