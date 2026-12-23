import { SyntaxKind, type Declaration, type Node } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isFunctionLike,
  isFunctionTypeNode,
  isIdentifier,
  isNamespaceImport,
  isNewExpression,
  isShorthandPropertyAssignment,
} from 'typescript/ast/is';
import { SymbolFlags, type Symbol } from 'typescript/sync';
import { contextualPropertiesOf } from '../quick-info/contextual-property.js';
import { invokingCallOf } from '../quick-info/invoking-call.js';
import { symbolAtToken } from '../quick-info/token-symbol.js';
import type { ProgramView } from '../session/program-view.js';
import { siteOfDeclaration, type DefinitionSite } from './definition-site.js';

function declarationsOf(view: ProgramView, symbol: Symbol): Declaration[] {
  return symbol.declarations.flatMap((handle) => handle.resolve(view.project) ?? []);
}

function sameDeclaration(a: Node, b: Node): boolean {
  return a.pos === b.pos && a.end === b.end && a.kind === b.kind;
}

function skipsAlias(node: Node, declaration: Node | undefined): boolean {
  if (!isIdentifier(node) || declaration === undefined) return false;
  return node.parent === declaration || !isNamespaceImport(declaration);
}

function signatureSites(declarations: readonly Node[], constructors: boolean): DefinitionSite[] {
  const signatures = declarations.filter(constructors ? isConstructorDeclaration : isFunctionLike);
  const withBody = signatures.filter((d) => (d as { body?: Node }).body !== undefined);
  if (signatures.length === 0) return [];
  const chosen = withBody.length > 0 ? withBody : [signatures[signatures.length - 1]!];
  return chosen.map(siteOfDeclaration);
}

function isNameOfFunction(node: Node): boolean {
  const parent = node.parent;
  return isIdentifier(node) && isFunctionLike(parent) && (parent as { name?: Node }).name === node;
}

function sitesOfSymbol(
  view: ProgramView,
  symbol: Symbol,
  node: Node,
  excluded?: Node,
): DefinitionSite[] {
  const declarations = declarationsOf(view, symbol).filter(
    (d) => excluded === undefined || !sameDeclaration(d, excluded),
  );
  const call = invokingCallOf(node);
  const constructs =
    (call !== undefined && isNewExpression(call)) || node.kind === SyntaxKind.ConstructorKeyword;
  if (constructs && symbol.flags & SymbolFlags.Class && !(symbol.flags & SymbolFlags.Function)) {
    const members = declarations.filter(isClassLikeDeclaration).flatMap((c) => [...c.members]);
    const found = signatureSites(members, true);
    if (found.length > 0) return found;
  }
  if (call !== undefined || isNameOfFunction(node)) {
    const found = signatureSites(declarations, false);
    if (found.length > 0) return found;
  }
  return declarations.map(siteOfDeclaration);
}

function calledDeclarationOf(view: ProgramView, node: Node): Declaration | undefined {
  const call = invokingCallOf(node);
  const declaration =
    call && view.checker.getResolvedSignature(call)?.declaration?.resolve(view.project);
  return declaration !== undefined &&
    isFunctionLike(declaration) &&
    !isFunctionTypeNode(declaration)
    ? declaration
    : undefined;
}

function targetSymbolOf(view: ProgramView, node: Node, located?: Symbol): Symbol | undefined {
  const symbol = located ?? symbolAtToken(view, node);
  if (symbol === undefined || !(symbol.flags & SymbolFlags.Alias)) return symbol;
  if (!skipsAlias(node, declarationsOf(view, symbol)[0])) return symbol;
  const aliased = view.checker.getAliasedSymbol(symbol);
  return aliased.declarations.length > 0 ? aliased : symbol;
}

function classNameSites(view: ProgramView, symbol: Symbol): DefinitionSite[] {
  return declarationsOf(view, symbol).filter(isClassLikeDeclaration).map(siteOfDeclaration);
}

function ownDefinitionSitesOf(
  view: ProgramView,
  node: Node,
  located?: Symbol,
): readonly DefinitionSite[] {
  const { checker } = view;
  const symbol = targetSymbolOf(view, node, located);
  if (symbol === undefined) return [];
  if (isShorthandPropertyAssignment(node.parent)) {
    const value = checker.getShorthandAssignmentValueSymbol(node.parent);
    return value === undefined ? [] : declarationsOf(view, value).map(siteOfDeclaration);
  }
  const called = calledDeclarationOf(view, node);
  if (called === undefined) return sitesOfSymbol(view, symbol, node);
  const own = [siteOfDeclaration(called)];
  if (isConstructorDeclaration(called)) {
    const names = classNameSites(view, symbol);
    return node.kind === SyntaxKind.SuperKeyword ? [...own, ...names] : [...names, ...own];
  }
  const owner = checker.getSymbolOfDeclaration(called);
  if (checker.getRootSymbols(symbol).some((root) => root.id === owner.id)) return own;
  return [...sitesOfSymbol(view, symbol, node, called), ...own];
}

function enclosingFunction(node: Node): Node | undefined {
  for (let parent = node.parent; parent !== undefined; parent = parent.parent) {
    if (isFunctionLike(parent)) return parent;
  }
  return undefined;
}

export function definitionSitesOf(
  view: ProgramView,
  node: Node,
  located?: Symbol,
): readonly DefinitionSite[] {
  if (node.kind === SyntaxKind.SourceFile) return [];
  if (node.kind === SyntaxKind.ReturnKeyword) {
    const owner = enclosingFunction(node);
    return owner === undefined ? [] : [siteOfDeclaration(owner)];
  }
  const contextual = contextualPropertiesOf(view, node);
  const fromContext = (contextual ?? []).flatMap((symbol) =>
    declarationsOf(view, symbol).map(siteOfDeclaration),
  );
  if (isShorthandPropertyAssignment(node.parent)) {
    return [...ownDefinitionSitesOf(view, node, located), ...fromContext];
  }
  return contextual === undefined ? ownDefinitionSitesOf(view, node, located) : fromContext;
}
