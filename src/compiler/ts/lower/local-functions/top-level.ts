import type { SourceFile, VariableDeclaration } from 'typescript/ast';
import { isVariableStatement } from 'typescript/ast/is';
import { eachNamespaceStatement } from '../../namespaces.js';

export function topLevelDeclarations(
  sourceFile: SourceFile,
): ReadonlyMap<string, readonly VariableDeclaration[]> {
  const topDecls = new Map<string, VariableDeclaration[]>();
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    if (!isVariableStatement(stmt)) return;
    const into = topDecls.get(prefix) ?? [];
    into.push(...stmt.declarationList.declarations);
    topDecls.set(prefix, into);
  });
  return topDecls;
}
