import ts from 'typescript';
import { writtenModuleName } from '../module-names.js';

export const constantShown = (
  decl: ts.VariableDeclaration | ts.PropertyDeclaration,
  sourceFile: ts.SourceFile,
): string =>
  `${ts.isPropertyDeclaration(decl) ? 'Static field' : 'Module const'} ` +
  `"${writtenModuleName(decl, sourceFile)}"`;
