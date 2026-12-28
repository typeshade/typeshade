import { NodeFlags } from 'typescript/ast';
import type { Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import {
  findAncestor,
  isBindingElement,
  isBlock,
  isCaseBlock,
  isCatchClause,
  isClassDeclaration,
  isClassExpression,
  isClassStaticBlockDeclaration,
  isComputedPropertyName,
  isDecorator,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isImportClause,
  isImportEqualsDeclaration,
  isImportSpecifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNamespaceImport,
  isParameterDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeParameterDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { getCombinedNodeFlags } from 'typescript/ast/utils';
import { isCodeSignature } from '../syntax/code-signature.js';

export type Space = 'type' | 'value';

interface Declared {
  readonly node: Node;
  readonly scope: Node;
  readonly spaces: readonly Space[];
}

export type Scopes = ReadonlyMap<string, readonly Declared[]>;

const isBlockScope = (n: Node): boolean =>
  isBlock(n) || isSourceFile(n) || isModuleBlock(n) || isCaseBlock(n);

const isFunctionScope = (n: Node): boolean =>
  isCodeSignature(n) || isSourceFile(n) || isModuleBlock(n) || isClassStaticBlockDeclaration(n);

const above = (n: Node, holds: (n: Node) => boolean): Node =>
  findAncestor(n.parent, holds) ?? n.getSourceFile();

const bodyOf = (scope: Node): Node => {
  const { body } = scope as { readonly body?: Node };
  return body !== undefined && isCodeSignature(scope) ? body : scope;
};

function scopeOfVariable(d: VariableDeclaration): Node {
  if (isCatchClause(d.parent)) return d.parent;
  if ((getCombinedNodeFlags(d) & NodeFlags.BlockScoped) === 0)
    return bodyOf(above(d, isFunctionScope));
  const holder = d.parent.parent;
  return isVariableStatement(holder) ? above(holder, isBlockScope) : holder;
}

function scopeOfBinding(name: Node): Node {
  const holder = findAncestor(name, (n) => isParameterDeclaration(n) || isVariableDeclaration(n))!;
  return isVariableDeclaration(holder) ? scopeOfVariable(holder) : holder.parent;
}

function declaredBy(n: Node): (Declared & { readonly name: Node }) | undefined {
  if (isTypeParameterDeclaration(n))
    return { node: n, name: n.name, scope: n.parent, spaces: ['type'] };
  if (isParameterDeclaration(n) || isVariableDeclaration(n) || isBindingElement(n))
    return n.name && { node: n, name: n.name, scope: scopeOfBinding(n), spaces: ['value'] };
  if (isFunctionExpression(n) || isClassExpression(n))
    return n.name && { node: n, name: n.name, scope: n, spaces: ['type', 'value'] };
  if (isInterfaceDeclaration(n) || isTypeAliasDeclaration(n))
    return { node: n, name: n.name, scope: above(n, isBlockScope), spaces: ['type'] };
  if (isFunctionDeclaration(n))
    return n.name && { node: n, name: n.name, scope: above(n, isBlockScope), spaces: ['value'] };
  const both =
    isClassDeclaration(n) ||
    isEnumDeclaration(n) ||
    isModuleDeclaration(n) ||
    isImportClause(n) ||
    isImportSpecifier(n) ||
    isNamespaceImport(n) ||
    isImportEqualsDeclaration(n);
  return both && n.name
    ? { node: n, name: n.name, scope: above(n, isBlockScope), spaces: ['type', 'value'] }
    : undefined;
}

export function scopesOf(sourceFile: SourceFile): Scopes {
  const out = new Map<string, Declared[]>();
  const visit = (n: Node): void => {
    const declared = declaredBy(n);
    if (declared !== undefined && isIdentifier(declared.name)) {
      const of = out.get(declared.name.text) ?? [];
      out.set(declared.name.text, of);
      of.push(declared);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

export function declarationAt(
  scopes: Scopes,
  name: string,
  at: Node,
  space: Space,
): Node | 'unclear' | undefined {
  const declared = (scopes.get(name) ?? []).filter((d) => d.spaces.includes(space));
  if (declared.length === 0) return undefined;
  const outside = new Set<Node>();
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (isDecorator(n) || isComputedPropertyName(n))
      outside.add(isParameterDeclaration(n.parent) ? n.parent.parent : n.parent);
    if (outside.has(n)) continue;
    const isBody = space === 'value' && isBlock(n) && isCodeSignature(n.parent);
    const here = declared.filter((d) => d.scope === n || (isBody && d.scope === n!.parent));
    if (here.length === 1) return here[0]!.node;
    if (here.length > 1 || isModuleBlock(n)) return 'unclear';
  }
  return undefined;
}
