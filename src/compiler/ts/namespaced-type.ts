import { SyntaxKind } from 'typescript/ast';
import type { Identifier, ModuleDeclaration, Statement } from 'typescript/ast';
import {
  isIdentifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { createScanner } from 'typescript/ast/scanner';
import { writtenFile } from './written-context.js';

function membersOf(declaration: ModuleDeclaration): readonly Statement[] {
  const { body } = declaration;
  if (body === undefined) return [];
  if (isModuleBlock(body)) return body.statements;
  return isModuleDeclaration(body) ? [body] : [];
}

function declaresType(
  statements: readonly Statement[],
  path: readonly Identifier[],
  file: string | undefined,
): boolean {
  const [head, ...rest] = path;
  if (head === undefined) return false;
  if (rest.length === 0) {
    return statements.some(
      (stmt) =>
        (isTypeAliasDeclaration(stmt) || isInterfaceDeclaration(stmt)) &&
        stmt.name.text === head.text,
    );
  }
  return statements.some(
    (stmt) =>
      isModuleDeclaration(stmt) &&
      isIdentifier(stmt.name) &&
      stmt.name.text === head.text &&
      writtenFile(stmt.name) === file &&
      declaresType(membersOf(stmt), rest, file),
  );
}

const spellsKeyword = (stmt: ModuleDeclaration): boolean => {
  const sourceFile = stmt.getSourceFile();
  const afterModifiers = stmt.modifiers?.end ?? stmt.getStart(sourceFile);
  const scanner = createScanner(true);
  scanner.setText(sourceFile.text.slice(afterModifiers, stmt.name.getStart(sourceFile)));
  return scanner.scan() !== SyntaxKind.EndOfFile;
};

const isGlobalAugmentation = (stmt: Statement): stmt is ModuleDeclaration =>
  isModuleDeclaration(stmt) &&
  stmt.keyword === SyntaxKind.ModuleKeyword &&
  (stmt.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) ?? false) &&
  isIdentifier(stmt.name) &&
  stmt.name.text === 'global' &&
  !spellsKeyword(stmt);

export function declaresNamespacedType(path: readonly Identifier[]): boolean {
  const first = path[0];
  if (first === undefined) return false;
  const { statements } = first.getSourceFile();
  const roots = [...statements, ...statements.filter(isGlobalAugmentation).flatMap(membersOf)];
  return declaresType(roots, path, writtenFile(first));
}
