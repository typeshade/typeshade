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

const PLAIN_EXPORT =
  /\bexport[ \t\r\n]+(?:declare[ \t\r\n]+)?(?:const|let|var|function|class|enum|interface|namespace|type[ \t\r\n]+[\w$]+)\b/g;
const OTHER_BINDING = /\bimport\b|\bexport\b|\bmodule\s*["']|\bglobal\s*\{/;

const writesOtherBinding = ({ sf }: ProgramFile): boolean =>
  sf.statements.some(
    (statement) =>
      !isImportDeclaration(statement) &&
      !isExportDeclaration(statement) &&
      OTHER_BINDING.test(statement.getText(sf).replace(PLAIN_EXPORT, '')),
  );

// Why: where aliases can form a cycle, the target that the checker of TypeScript 7.1 gives for one
// depends on the names it was asked before. An alias in a block, a default export and a module
// augmentation do the same or give one declaration two names. So a program that writes anything but
// the plain exports is asked for every name.
export const aliasesDependOnOrder = (files: readonly ProgramFile[]): boolean =>
  hasImportCycle(files) || files.some(writesOtherBinding);
