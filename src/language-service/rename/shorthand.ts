import {
  getNameOfDeclaration,
  type Declaration,
  type Node,
  type ShorthandPropertyAssignment,
} from 'typescript/ast';
import {
  isBindingElement,
  isIdentifier,
  isObjectBindingPattern,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isShorthandPropertyAssignment,
} from 'typescript/ast/is';
import { SymbolFlags, type Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import {
  siteKey,
  symbolReferencesAt,
  type ReferenceSite,
  type SymbolReferences,
} from '../references/symbol-references.js';

export type ShorthandName = 'binding' | 'literal';

const MEMBER = SymbolFlags.Property | SymbolFlags.Method | SymbolFlags.Accessor;

export function shorthandNameOf(node: Node): ShorthandName | undefined {
  const parent = node.parent;
  if (isShorthandPropertyAssignment(parent) && parent.name === node) return 'literal';
  return isIdentifier(node) &&
    isBindingElement(parent) &&
    parent.name === node &&
    parent.propertyName === undefined &&
    parent.dotDotDotToken === undefined &&
    isObjectBindingPattern(parent.parent)
    ? 'binding'
    : undefined;
}

export interface Renamed {
  readonly local: boolean;
  readonly symbol: Symbol;
}

function valueSymbolOf(view: ProgramView, node: Node): Symbol | undefined {
  return shorthandNameOf(node) === 'literal'
    ? view.checker.getShorthandAssignmentValueSymbol(node.parent as ShorthandPropertyAssignment)
    : view.checker.getSymbolAtLocation(node);
}

function isMemberName(name: Node | undefined): boolean {
  const owner = name?.parent;
  return (
    owner !== undefined &&
    (isPropertySignatureDeclaration(owner) ||
      isPropertyDeclaration(owner) ||
      isPropertyAssignment(owner) ||
      isShorthandPropertyAssignment(owner))
  );
}

function identifiersNamed(root: Node, name: string): Node[] {
  const found: Node[] = [];
  const visit = (node: Node): void => {
    if (isIdentifier(node) && node.text === name) found.push(node);
    node.forEachChild(visit);
  };
  visit(root);
  return found;
}

export function renamedAt(view: ProgramView, token: Node): Renamed | undefined {
  const { checker } = view;
  const literal = shorthandNameOf(token) === 'literal';
  const symbol = valueSymbolOf(view, token);
  return symbol === undefined
    ? undefined
    : { symbol, local: literal || (symbol.flags & MEMBER) === 0 };
}

export function localReferences(
  view: ProgramView,
  uri: string,
  offset: number,
  renamed: Renamed,
): readonly SymbolReferences[] {
  if (!renamed.local) return symbolReferencesAt(view, uri, offset, true);
  const { symbol } = renamed;
  const names = symbol.declarations.flatMap((handle) => {
    const declaration = handle.resolve(view.project);
    const name = declaration && getNameOfDeclaration(declaration as Declaration);
    return name === undefined ? [] : [name];
  });
  const first = names[0];
  const references =
    first === undefined
      ? symbolReferencesAt(view, uri, offset, true)
      : symbolReferencesAt(
          view,
          view.paths.uriOf(first.getSourceFile().fileName),
          first.getStart(first.getSourceFile()),
          true,
        );
  const isSymbol = (node: Node): boolean => valueSymbolOf(view, node)?.id === symbol.id;
  const seen = new Set<string>();
  const unseen = ({ node }: ReferenceSite): boolean => {
    const key = siteKey(node);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const listed = references.map(({ definitionName, sites }) => ({
    definitionName,
    sites: sites
      .filter((site) => !isMemberName(definitionName) || isSymbol(site.node))
      .filter(unseen),
  }));
  const declared = [...new Set(names.map((name) => name.getSourceFile()))];
  const written = declared
    .flatMap((sourceFile) => identifiersNamed(sourceFile, symbol.name))
    .filter(isSymbol)
    .map((node) => ({ node, isDeclaration: false }))
    .filter(unseen);
  return [...listed, { definitionName: first, sites: written }];
}
export function editText(renamed: Renamed, site: Node, oldName: string, newName: string): string {
  if (shorthandNameOf(site) === undefined) return newName;
  return renamed.local ? `${oldName}: ${newName}` : `${newName}: ${oldName}`;
}
