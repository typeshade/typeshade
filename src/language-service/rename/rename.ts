import { isIdentifier } from 'typescript/ast/is';
import { symbolNodeAt } from '../references/adjusted-location.js';
import { locationOfNode, isInAmbientLibrary } from '../references/node-location.js';
import { symbolReferencesAt } from '../references/symbol-references.js';
import type { ProgramView } from '../session/program-view.js';
import { pickPartsAt } from '../swizzle/swizzle-picks.js';
import type { TypeshadeRange, TypeshadeTextEdit } from '../types.js';
import {
  isRenameableName,
  isRenameRefusedBySyntax,
  isRenameRefusedForSymbol,
} from './rename-refusals.js';

export function prepareRename(
  view: ProgramView,
  uri: string,
  offset: number,
): { range: TypeshadeRange; placeholder: string } | undefined {
  const sourceFile = view.sourceFile(uri);
  if (sourceFile === undefined || isRenameRefusedBySyntax(sourceFile, offset)) return undefined;
  const token = symbolNodeAt(sourceFile, offset, true);
  if (token === undefined || !isIdentifier(token)) return undefined;
  const symbol = view.checker.getSymbolAtLocation(token);
  if (symbol === undefined || isRenameRefusedForSymbol(view, symbol)) return undefined;
  if (pickPartsAt(view, token).length > 0) return undefined;
  const location = locationOfNode(view, token);
  return location === undefined ? undefined : { range: location.range, placeholder: token.text };
}

export function rename(
  view: ProgramView,
  uri: string,
  offset: number,
  newName: string,
): Readonly<Record<string, readonly TypeshadeTextEdit[]>> {
  if (prepareRename(view, uri, offset) === undefined) return {};
  const edits: Record<string, TypeshadeTextEdit[]> = {};
  for (const { sites } of symbolReferencesAt(view, uri, offset, true)) {
    for (const { node } of sites) {
      if (!isRenameableName(node) || isInAmbientLibrary(view, node)) continue;
      const location = locationOfNode(view, node);
      if (location !== undefined)
        (edits[location.uri] ??= []).push({ range: location.range, newText: newName });
    }
  }
  return edits;
}
