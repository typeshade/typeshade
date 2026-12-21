import { logicalTypeKey as typeKey } from '../../optional.js';
import { ts } from '../../api/index.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { LoweringScope, authorTypeText } from '../../context.js';
import { optionalConditionSentence } from '../optional-values.js';
import { lowerExpression } from '../expression.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';

export function lowerBlock(
  node: ts.Block,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  scope.push();
  try {
    return scope.lower.statements(node.statements, sourceFile, scope, diagnostics);
  } finally {
    scope.pop();
  }
}

export function lowerIf(
  node: ts.IfStatement,
  sourceFile: ts.SourceFile,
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
  const thenBody = lowerBranch(node.thenStatement, sourceFile, scope, diagnostics);
  const ifArms: { cond: Expr; body: readonly Stmt[] }[] = [{ cond, body: thenBody }];
  let elseBody: readonly Stmt[] | undefined;
  if (node.elseStatement) {
    if (ts.isIfStatement(node.elseStatement)) {
      const nested = lowerIf(node.elseStatement, sourceFile, scope, diagnostics);
      if (nested && nested.s === 'if') {
        ifArms.push(...nested.arms);
        elseBody = nested.elseBody;
      }
    } else {
      elseBody = lowerBranch(node.elseStatement, sourceFile, scope, diagnostics);
    }
  }
  return { s: 'if', arms: ifArms, elseBody };
}

function lowerBranch(
  node: ts.Statement,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  if (ts.isBlock(node)) return lowerBlock(node, sourceFile, scope, diagnostics);
  scope.push();
  try {
    const one = scope.lower.statement(node, sourceFile, scope, diagnostics);
    if (!one) return [];
    return Array.isArray(one) ? one : [one];
  } finally {
    scope.pop();
  }
}
