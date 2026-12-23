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
  isShorthandPropertyAssignment,
} from 'typescript/ast/is';
import { SymbolFlags, type Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import {
  siteKey,
  symbolReferencesAt,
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

export function renamedAt(view: ProgramView, token: Node): Renamed | undefined {
  const { checker } = view;
  const literal = shorthandNameOf(token) === 'literal';
  const symbol = literal
    ? checker.getShorthandAssignmentValueSymbol(token.parent as ShorthandPropertyAssignment)
    : checker.getSymbolAtLocation(token);
  return symbol === undefined
    ? undefined
    : { symbol, local: literal || (symbol.flags & MEMBER) === 0 };
}

export function localReferences(
  view: ProgramView,
  uri: string,
  offset: number,
  token: Node,
  renamed: Renamed,
): readonly SymbolReferences[] {
  const { symbol } = renamed;
  if (!renamed.local || shorthandNameOf(token) === undefined || symbol.flags & SymbolFlags.Alias) {
    return symbolReferencesAt(view, uri, offset, true);
  }
  const names = symbol.declarations.flatMap((handle) => {
    const declaration = handle.resolve(view.project);
    const name = declaration && getNameOfDeclaration(declaration as Declaration);
    return name === undefined ? [] : [name];
  });
  const first = names[0];
  if (first === undefined) return [];
  const declared = new Set(names.map(siteKey));
  const sourceFile = first.getSourceFile();
  return symbolReferencesAt(
    view,
    view.paths.uriOf(sourceFile.fileName),
    first.getStart(sourceFile),
    true,
  ).filter(
    ({ definitionName }) => definitionName !== undefined && declared.has(siteKey(definitionName)),
  );
}

export function editText(renamed: Renamed, site: Node, oldName: string, newName: string): string {
  if (shorthandNameOf(site) === undefined) return newName;
  return renamed.local ? `${oldName}: ${newName}` : `${newName}: ${oldName}`;
}
