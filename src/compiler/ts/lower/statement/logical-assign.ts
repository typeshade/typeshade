import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { lowerAccessorTarget, refuseReadonlyWrite } from '../class-access.js';
import { withoutHoists } from '../on-trial.js';
import { lowerLValue } from './lvalue.js';

const LOGICAL_ASSIGNMENTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
]);

export function isLogicalAssignment(operator: SyntaxKind): boolean {
  return LOGICAL_ASSIGNMENTS.has(operator);
}

export function refuseReadOnlyLogicalAssign(
  left: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const attempt: TsCompilerDiagnostic[] = [];
  withoutHoists(scope, () => {
    const accessor = lowerAccessorTarget(left, false, sourceFile, scope, attempt);
    const target =
      accessor === 'not-an-accessor'
        ? lowerLValue(left, sourceFile, scope, attempt, false, true)
        : undefined;
    if (target) refuseReadonlyWrite(target, left, sourceFile, scope, attempt);
  });
  const readOnly = attempt.filter((d) => d.code === TS_CODES.CONST_ASSIGN);
  diagnostics.push(...readOnly);
  return readOnly.length > 0;
}
