import { ts } from './api/index.js';
import { writtenFile } from './written-context.js';

function membersOf(declaration: ts.ModuleDeclaration): readonly ts.Statement[] {
  const { body } = declaration;
  if (body === undefined) return [];
  if (ts.isModuleBlock(body)) return body.statements;
  return ts.isModuleDeclaration(body) ? [body] : [];
}

function declaresType(
  statements: readonly ts.Statement[],
  path: readonly ts.Identifier[],
  file: string | undefined,
): boolean {
  const [head, ...rest] = path;
  if (head === undefined) return false;
  if (rest.length === 0) {
    return statements.some(
      (stmt) =>
        (ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt)) &&
        stmt.name.text === head.text,
    );
  }
  return statements.some(
    (stmt) =>
      ts.isModuleDeclaration(stmt) &&
      ts.isIdentifier(stmt.name) &&
      stmt.name.text === head.text &&
      writtenFile(stmt.name) === file &&
      declaresType(membersOf(stmt), rest, file),
  );
}

const isGlobalAugmentation = (stmt: ts.Statement): stmt is ts.ModuleDeclaration =>
  ts.isModuleDeclaration(stmt) && (stmt.flags & ts.NodeFlags.GlobalAugmentation) !== 0;

export function declaresNamespacedType(path: readonly ts.Identifier[]): boolean {
  const first = path[0];
  if (first === undefined) return false;
  const { statements } = first.getSourceFile();
  const roots = [...statements, ...statements.filter(isGlobalAugmentation).flatMap(membersOf)];
  return declaresType(roots, path, writtenFile(first));
}
