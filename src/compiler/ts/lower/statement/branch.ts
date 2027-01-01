import { logicalTypeKey as typeKey } from '../../optional.js';
import type { IfStatement, SourceFile } from 'typescript/ast';
import { isIfStatement } from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { LoweringScope, authorTypeText } from '../../context.js';
import { optionalConditionSentence } from '../optional-values.js';
import { asOneUnit } from '../../sequence/moved.js';
import { continuingItsIf } from '../../sequence/written-branch.js';
import { withSpan } from '../../span.js';
import { lowerBody } from '../control/body.js';
import { lowerExpression } from '../expression.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';

export function lowerIf(
  node: IfStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const optional = optionalConditionSentence(node.expression, scope, sourceFile);
  if (optional !== undefined) {
    pushDiag(diagnostics, sourceFile, node.expression, optional, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  const cond = lowerExpression(node.expression, sourceFile, scope, diagnostics);
  if (!cond) return undefined;
  if (typeKey(cond.type) !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      `if condition must be bool, got ${authorTypeText(cond.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const thenBody = lowerBody(node.thenStatement, sourceFile, scope, diagnostics);
  const ifArms: { cond: Expr; body: readonly Stmt[] }[] = [{ cond, body: thenBody }];
  let elseBody: readonly Stmt[] | undefined;
  if (node.elseStatement) {
    if (isIfStatement(node.elseStatement)) {
      const mark = scope.hoistMark();
      const nested = lowerIf(node.elseStatement, sourceFile, scope, diagnostics);
      const setup = scope.takeHoisted(mark);
      if (nested && setup.length > 0) {
        elseBody = asOneUnit(setup, [continuingItsIf(nested)]);
        for (const s of elseBody) withSpan(s, sourceFile, node.elseStatement);
      } else if (nested && nested.s === 'if') {
        ifArms.push(...nested.arms);
        elseBody = nested.elseBody;
      }
    } else {
      elseBody = lowerBody(node.elseStatement, sourceFile, scope, diagnostics);
    }
  }
  return { s: 'if', arms: ifArms, elseBody };
}
