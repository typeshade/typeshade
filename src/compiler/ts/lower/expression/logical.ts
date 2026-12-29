import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { Expr, LogOp, Stmt } from '../../../../core/ir/nodes.js';
import { boolT } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { shortCircuit } from '../../sequence/moved.js';
import { pushDiag } from '../push-diag.js';

export function lowerLogical(
  log: LogOp,
  left: Expr,
  right: Expr,
  rightSetup: readonly Stmt[],
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (typeKey(left.type) !== 'bool' || typeKey(right.type) !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Logical "${log}" requires bool operands.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (rightSetup.length > 0) {
    const fixed: Expr = { op: 'lit', type: boolT, value: log === '||' };
    return log === '&&'
      ? scope.selectWithSetup(node, left, right, fixed, rightSetup, [], shortCircuit)
      : scope.selectWithSetup(node, left, fixed, right, [], rightSetup, shortCircuit);
  }
  return { op: 'logical', type: boolT, lop: log, a: left, b: right };
}
