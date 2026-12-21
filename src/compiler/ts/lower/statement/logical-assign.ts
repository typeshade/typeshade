import { ts } from '../../api/index.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { lowerAccessorTarget, refuseReadonlyWrite } from '../class-access.js';
import { lowerLValue } from './lvalue.js';

const LOGICAL_ASSIGNMENTS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
]);

export function isLogicalAssignment(operator: ts.SyntaxKind): boolean {
  return LOGICAL_ASSIGNMENTS.has(operator);
}

export function refuseReadOnlyLogicalAssign(
  left: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const attempt: TsCompilerDiagnostic[] = [];
  const accessor = lowerAccessorTarget(left, false, sourceFile, scope, attempt);
  const target =
    accessor === 'not-an-accessor'
      ? lowerLValue(left, sourceFile, scope, attempt, false, true)
      : undefined;
  if (target) refuseReadonlyWrite(target, left, sourceFile, scope, attempt);
  const readOnly = attempt.filter((d) => d.code === TS_CODES.CONST_ASSIGN);
  diagnostics.push(...readOnly);
  return readOnly.length > 0;
}
