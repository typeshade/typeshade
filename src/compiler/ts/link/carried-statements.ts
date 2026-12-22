import type { Statement } from 'typescript/ast';
import {
  isExportAssignment,
  isExportDeclaration,
  isImportDeclaration,
  isImportEqualsDeclaration,
} from 'typescript/ast/is';
import { isDirectiveStatement } from '../directive-statement.js';
import type { ProgramFile, Unit } from './types.js';

export interface CarryInputs {
  readonly entry: ProgramFile;
  readonly aliasTarget: ProgramFile | undefined;
  readonly unitOfStatement: ReadonlyMap<Statement, Unit>;
  readonly kept: ReadonlySet<Unit>;
  readonly dropped: ReadonlySet<Unit>;
}

export function carries(inputs: CarryInputs, f: ProgramFile, stmt: Statement): boolean {
  const { entry, aliasTarget } = inputs;
  if (
    isDirectiveStatement(stmt) ||
    isImportDeclaration(stmt) ||
    isImportEqualsDeclaration(stmt) ||
    (isExportDeclaration(stmt) && (stmt.moduleSpecifier !== undefined || f !== entry)) ||
    (isExportAssignment(stmt) && f !== entry && f !== aliasTarget)
  ) {
    return false;
  }
  const unit = inputs.unitOfStatement.get(stmt);
  return unit === undefined || (inputs.kept.has(unit) && !inputs.dropped.has(unit));
}
