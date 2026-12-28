import type { Identifier, SourceFile } from 'typescript/ast';
import type { Symbol } from 'typescript/sync';
import { hiddenLibraryTypes } from '../../compiler/ts/type-map/hiding-declarations.js';
import type { ProgramView } from '../session/program-view.js';
import { ambientDeclarationsOf } from './ambient-declarations.js';

const hiddenOf = new WeakMap<SourceFile, ReadonlySet<string>>();

export function isHiddenIn(sourceFile: SourceFile, name: string): boolean {
  let hidden = hiddenOf.get(sourceFile);
  if (hidden === undefined) {
    hidden = hiddenLibraryTypes(sourceFile);
    hiddenOf.set(sourceFile, hidden);
  }
  return hidden.has(name);
}

export function namesLibraryType(
  view: ProgramView,
  sourceFile: SourceFile,
  name: Identifier,
  symbol: Symbol | undefined = undefined,
): boolean {
  if (!isHiddenIn(sourceFile, name.text)) return true;
  const named = symbol ?? view.checker.getSymbolAtLocation(name);
  return named !== undefined && ambientDeclarationsOf(view, named) !== undefined;
}
