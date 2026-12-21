import { ts } from '../../api/index.js';
import { namespaceMemberName } from '../../namespaces.js';

export function isNamespaceConst(stmt: ts.Statement): boolean {
  return ts.isVariableStatement(stmt) && (stmt.declarationList.flags & ts.NodeFlags.Const) !== 0;
}

export function namespaceNamesOf(sourceFile: ts.SourceFile): string[] {
  const out: string[] = [];
  const walk = (statements: readonly ts.Statement[], prefix: string): void => {
    for (const stmt of statements) {
      if (!ts.isModuleDeclaration(stmt) || !ts.isIdentifier(stmt.name)) continue;
      if (stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) continue;
      const name = prefix === '' ? stmt.name.text : namespaceMemberName(prefix, stmt.name.text);
      out.push(name);
      const body = stmt.body;
      if (body === undefined) continue;
      if (ts.isModuleBlock(body)) walk(body.statements, name);
      else if (ts.isModuleDeclaration(body)) walk([body], name);
    }
  };
  walk(sourceFile.statements, '');
  return out;
}
