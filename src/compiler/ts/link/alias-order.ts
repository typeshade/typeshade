import { isExportDeclaration, isImportDeclaration } from 'typescript/ast/is';
import type { ProgramFile } from './types.js';

function hasImportCycle(files: readonly ProgramFile[]): boolean {
  const open = new Set<ProgramFile>();
  const closed = new Set<ProgramFile>();
  const reachesItself = (file: ProgramFile): boolean => {
    if (closed.has(file)) return false;
    if (open.has(file)) return true;
    open.add(file);
    if (file.imports.some(reachesItself)) return true;
    open.delete(file);
    closed.add(file);
    return false;
  };
  return files.some(reachesItself);
}

const INNER_ALIAS = /\bimport\b|\bexport\s*(?:type\s*)?[{*/]/;

const writesInnerAlias = ({ sf }: ProgramFile): boolean =>
  sf.statements.some(
    (statement) =>
      !isImportDeclaration(statement) &&
      !isExportDeclaration(statement) &&
      INNER_ALIAS.test(statement.getText(sf)),
  );

// Why: where aliases can form a cycle, the target that the checker of TypeScript 7.1 gives for one
// depends on the names it was asked before. An alias written inside a statement is refused or rare,
// and it also binds into the function around its block, over a parameter or a variable.
export const aliasesDependOnOrder = (files: readonly ProgramFile[]): boolean =>
  hasImportCycle(files) || files.some(writesInnerAlias);
