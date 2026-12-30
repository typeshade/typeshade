import type { Expression, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { SyntaxKind } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { isFunctionValue } from '../../function-values/registry.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { optionalAbsence, optionalHolding } from '../../optional.js';
import { peeking } from '../peek.js';

const optionalOfFunction = (read: Expr): ShaderType | undefined =>
  isFunctionValue(read.type) ? optionalHolding(read)?.type : undefined;

export const functionStateOf = (read: Expr): number =>
  optionalAbsence(optionalOfFunction(read)) ?? 0;

export function takesAFunctionWithItsState(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  written?: ShaderType,
): boolean {
  const e = underAssertions(node);
  if (isConditionalExpression(e))
    return (
      takesAFunctionWithItsState(e.whenTrue, sourceFile, scope, written) ||
      takesAFunctionWithItsState(e.whenFalse, sourceFile, scope, written)
    );
  if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.QuestionQuestionToken)
    return takesAFunctionWithItsState(e.right, sourceFile, scope, written);
  if (!isIdentifier(e) && !isPropertyAccessExpression(e) && !isElementAccessExpression(e))
    return false;
  const read = peeking(scope, (unsaid) =>
    scope.lower.expression(e, sourceFile, scope, unsaid, written),
  );
  return read !== undefined && functionStateOf(read) !== 0;
}
