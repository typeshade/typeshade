import type { Node, TypeAliasDeclaration, TypeParameterDeclaration } from 'typescript/ast';
import { isTypeAliasDeclaration } from 'typescript/ast/is';
import { directiveStatementOf } from '../../compiler/ts/directive-statement.js';
import { isAmbientDeclaration } from '../hover/ambient-declarations.js';
import { spellTypeNode } from './type-spelling.js';

const isShaderAlias = (declaration: Node): declaration is TypeAliasDeclaration =>
  isTypeAliasDeclaration(declaration) &&
  !isAmbientDeclaration(declaration) &&
  directiveStatementOf(declaration.getSourceFile()) !== undefined;

export function writtenAliasLine(head: string, declaration: Node | undefined): string | undefined {
  if (declaration === undefined || !isShaderAlias(declaration)) return undefined;
  const parameters: readonly TypeParameterDeclaration[] = declaration.typeParameters ?? [];
  const generics =
    parameters.length === 0 ? '' : `<${parameters.map((p) => spellTypeNode(p)).join(', ')}>`;
  return `${head}${generics} = ${spellTypeNode(declaration.type)}`;
}
