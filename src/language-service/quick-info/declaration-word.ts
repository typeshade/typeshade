import type { Node } from 'typescript/ast';
import { ModifierFlags, NodeFlags } from 'typescript/ast';
import {
  isClassExpression,
  isEnumDeclaration,
  isFunctionLike,
  isGetAccessorDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isIdentifier,
  isParameterDeclaration,
  isSetAccessorDeclaration,
  isSourceFile,
} from 'typescript/ast/is';
import { getCombinedModifierFlags, getCombinedNodeFlags } from 'typescript/ast/utils';
import type { SymbolCategory } from './category.js';

export function isLocalDeclaration(declaration: Node): boolean {
  for (let parent = declaration.parent; parent !== undefined; parent = parent.parent) {
    if (isSourceFile(parent) || isModuleBlock(parent)) return false;
    if (isFunctionLike(parent)) return true;
  }
  return false;
}

function variableWord(declaration: Node | undefined): string {
  if (declaration === undefined) return 'var';
  if (isParameterDeclaration(declaration)) return '(parameter)';
  const flags = getCombinedNodeFlags(declaration);
  if ((flags & NodeFlags.AwaitUsing) === NodeFlags.AwaitUsing) return 'await using';
  if (flags & NodeFlags.Using) return 'using';
  if (flags & NodeFlags.Const) return 'const';
  if (flags & NodeFlags.Let) return 'let';
  return isLocalDeclaration(declaration) ? '(local var)' : 'var';
}

const WORDS: Record<SymbolCategory, (declaration: Node | undefined, named: boolean) => string> = {
  variable: variableWord,
  property: () => '(property)',
  accessor: (declaration, named) => {
    if (!named || declaration === undefined) return '(property)';
    if (isGetAccessorDeclaration(declaration)) return '(getter)';
    return isSetAccessorDeclaration(declaration) ? '(setter)' : '(property)';
  },
  function: (declaration) =>
    declaration !== undefined && isLocalDeclaration(declaration) ? '(local function)' : 'function',
  method: () => '(method)',
  constructor: () => 'constructor',
  class: (declaration) =>
    declaration !== undefined && isClassExpression(declaration) ? '(local class)' : 'class',
  interface: () => 'interface',
  typeAlias: () => 'type',
  enum: (declaration) =>
    declaration !== undefined &&
    isEnumDeclaration(declaration) &&
    getCombinedModifierFlags(declaration) & ModifierFlags.Const
      ? 'const enum'
      : 'enum',
  enumMember: () => '(enum member)',
  module: (declaration) =>
    declaration !== undefined && isModuleDeclaration(declaration) && isIdentifier(declaration.name)
      ? 'namespace'
      : 'module',
  typeParameter: () => '(type parameter)',
  alias: () => '(alias)',
};

export function declarationWord(
  category: SymbolCategory,
  declaration: Node | undefined,
  named: boolean,
): string {
  return WORDS[category](declaration, named);
}
