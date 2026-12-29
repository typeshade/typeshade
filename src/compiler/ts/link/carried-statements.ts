import type { Identifier, Statement } from 'typescript/ast';
import { isExportAssignment, isExportDeclaration, isImportDeclaration } from 'typescript/ast/is';
import { isDirectiveStatement } from '../directive-statement.js';
import { isModuleAlias } from './module-syntax.js';
import type { ProgramFile, Unit } from './types.js';

export interface CarryInputs {
  readonly entry: ProgramFile;
  readonly aliasTarget: ProgramFile | undefined;
  readonly unitOfStatement: ReadonlyMap<Statement, Unit>;
  readonly kept: ReadonlySet<Unit>;
  readonly dropped: ReadonlySet<Identifier>;
}

export function carries(inputs: CarryInputs, f: ProgramFile, stmt: Statement): boolean {
  const { entry, aliasTarget } = inputs;
  if (
    isDirectiveStatement(stmt) ||
    isImportDeclaration(stmt) ||
    isModuleAlias(stmt) ||
    (isExportDeclaration(stmt) && (stmt.moduleSpecifier !== undefined || f !== entry)) ||
    (isExportAssignment(stmt) && f !== entry && f !== aliasTarget)
  ) {
    return false;
  }
  const unit = inputs.unitOfStatement.get(stmt);
  if (unit === undefined) return true;
  return inputs.kept.has(unit) && !unit.names.every((id) => inputs.dropped.has(id));
}
