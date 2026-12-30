import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import type { FunctionDeclaration, VariableStatement } from 'typescript/ast';

export const lineOf = (sourceFile: SourceFile, node: Node): number =>
  sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

export const has = (node: Node, kind: SyntaxKind): boolean =>
  (node as { readonly modifiers?: readonly Node[] }).modifiers?.some((m) => m.kind === kind) ??
  false;

export type Named = FunctionDeclaration | VariableStatement;

export function topStatements(sourceFile: SourceFile): readonly Node[] {
  const out: Node[] = [];
  const visit = (n: Node): void => {
    out.push(n);
    if (!isModuleDeclaration(n) || n.body === undefined) return;
    if (isModuleBlock(n.body)) n.body.statements.forEach(visit);
    else visit(n.body);
  };
  sourceFile.statements.forEach(visit);
  return out;
}

export function namesOf(statement: Node): readonly { readonly name: string; readonly at: Node }[] {
  if (isVariableStatement(statement))
    return statement.declarationList.declarations.flatMap((d) =>
      isIdentifier(d.name) ? [{ name: d.name.text, at: d }] : [],
    );
  if (isFunctionDeclaration(statement) && statement.name !== undefined)
    return [{ name: statement.name.text, at: statement }];
  return [];
}
