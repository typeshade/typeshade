import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { lowerTypeTest } from '../../tagged/type-test.js';
import { lowerUnionTest } from '../../union/test.js';
import { optionalConditionSentence } from '../optional-values.js';
import { lowerClearedEquality } from '../optional-values/cleared-equality.js';
import { lowerUndefinedTest } from '../optional-values/equality.js';
import { lowerNullish } from '../optional-values/nullish.js';
import { pushDiag } from '../push-diag.js';
import { logicalOperator, runtimeTypeTestSentence } from './operators.js';

export function lowerSpecialBinary(
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual: ShaderType | undefined,
): Expr | undefined | 'ordinary' {
  const asked = runtimeTypeTestSentence(node.operatorToken.kind);
  if (asked !== undefined) return lowerTypeTest(node, asked, sourceFile, scope, diagnostics);
  if (node.operatorToken.kind === SyntaxKind.QuestionQuestionToken) {
    return lowerNullish(node, sourceFile, scope, diagnostics, contextual);
  }
  const test = lowerUndefinedTest(node, sourceFile, scope, diagnostics);
  if (test !== 'not-a-test') return test;
  const unionTest = lowerUnionTest(node, sourceFile, scope, diagnostics);
  if (unionTest !== 'not-a-union-test') return unionTest;
  if (logicalOperator(node.operatorToken.kind) !== undefined) {
    for (const side of [node.left, node.right]) {
      const sentence = optionalConditionSentence(side, scope, sourceFile);
      if (sentence !== undefined) {
        pushDiag(diagnostics, sourceFile, side, sentence, TS_CODES.TYPE_MISMATCH);
        return undefined;
      }
    }
  }
  return lowerClearedEquality(node, sourceFile, scope, diagnostics);
}
