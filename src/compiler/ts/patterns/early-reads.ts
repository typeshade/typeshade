import type { BindingName, Identifier, Node, VariableDeclaration } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { declarationOf, isValueRead } from '../lower/closures.js';
import { isCodeSignature } from '../syntax/code-signature.js';

const isBoundBy = (name: BindingName, node: Node | undefined): boolean =>
  node !== undefined && node.pos >= name.pos && node.end <= name.end;

export function earlyRead(decl: VariableDeclaration): Identifier | undefined {
  let found: Identifier | undefined;
  const visit = (node: Node): void => {
    if (found !== undefined || isCodeSignature(node)) return;
    if (!isIdentifier(node)) node.forEachChild(visit);
    else if (isValueRead(node) && isBoundBy(decl.name, declarationOf(node))) found = node;
  };
  if (decl.initializer !== undefined) visit(decl.initializer);
  return found;
}
