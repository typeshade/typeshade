import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { SourceFile, Statement } from 'typescript/ast';
import {
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { namespaceMemberName } from '../../namespaces.js';

export function isNamespaceConst(stmt: Statement): boolean {
  return isVariableStatement(stmt) && (stmt.declarationList.flags & NodeFlags.Const) !== 0;
}

export function namespaceNamesOf(sourceFile: SourceFile): string[] {
  const out: string[] = [];
  const walk = (statements: readonly Statement[], prefix: string): void => {
    for (const stmt of statements) {
      if (!isModuleDeclaration(stmt) || !isIdentifier(stmt.name)) continue;
      if (stmt.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword)) continue;
      const name = prefix === '' ? stmt.name.text : namespaceMemberName(prefix, stmt.name.text);
      out.push(name);
      const body = stmt.body;
      if (body === undefined) continue;
      if (isModuleBlock(body)) walk(body.statements, name);
      else if (isModuleDeclaration(body)) walk([body], name);
    }
  };
  walk(sourceFile.statements, '');
  return out;
}
