import type { Node } from 'typescript/ast';
import {
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';

export function declaresValue(decl: Node | undefined): boolean {
  if (decl === undefined) return false;
  if (!isModuleDeclaration(decl)) return true;
  const body = decl.body;
  if (body === undefined) return false;
  if (isModuleDeclaration(body)) return declaresValue(body);
  if (!isModuleBlock(body)) return false;
  return body.statements.some(
    (st) =>
      !isInterfaceDeclaration(st) &&
      !isTypeAliasDeclaration(st) &&
      (!isModuleDeclaration(st) || declaresValue(st)),
  );
}
