import type { PropertyDeclaration, SourceFile, VariableDeclaration } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import { writtenModuleName } from '../module-names.js';

export const constantShown = (
  decl: VariableDeclaration | PropertyDeclaration,
  sourceFile: SourceFile,
): string =>
  `${isPropertyDeclaration(decl) ? 'Static field' : 'Module const'} ` +
  `"${writtenModuleName(decl, sourceFile)}"`;
