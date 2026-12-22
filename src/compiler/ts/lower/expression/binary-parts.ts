import type { BinaryExpression, Expression, SourceFile, SyntaxKind } from 'typescript/ast';
import { isBinaryExpression } from 'typescript/ast/is';
import { isLiteralOne, type LiteralOne } from '../../abstract-const/literal-one.js';

export interface BinaryParts {
  readonly site: Expression;
  readonly operator: SyntaxKind;
  readonly operatorText: string;
  readonly left: Expression;
  readonly right: Expression | LiteralOne;
}

export const binaryPartsOf = (node: BinaryExpression, sourceFile: SourceFile): BinaryParts => ({
  site: node,
  operator: node.operatorToken.kind,
  operatorText: node.operatorToken.getText(sourceFile),
  left: node.left,
  right: node.right,
});

export const writtenBinaryOf = (parts: BinaryParts): BinaryExpression | undefined =>
  isBinaryExpression(parts.site) && !isLiteralOne(parts.right) ? parts.site : undefined;

export const operandText = (operand: Expression | LiteralOne, sourceFile: SourceFile): string =>
  isLiteralOne(operand) ? '1' : operand.getText(sourceFile);
