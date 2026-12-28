import type { Expression, SourceFile } from 'typescript/ast';
import { SymbolFlags, type Symbol } from 'typescript/sync';
import { TYPE_DOCS } from '../docs.js';
import { attributeHover, builtinValueHover, typeNameHover } from '../hover/ambient-names.js';
import { ambientDeclarationsOf } from '../hover/ambient-declarations.js';
import { isHiddenIn } from '../hover/library-type.js';
import { builtinName } from '../hover/builtin-hover.js';
import type { HoverName } from '../hover/name-model.js';
import { documentationSections } from '../hover/render-name.js';
import type { ProgramView } from '../session/program-view.js';

export interface CompletionDetails {
  readonly detail?: string;
  readonly documentation?: string;
}

export interface CompletionPlace {
  readonly view: ProgramView;
  readonly sourceFile: SourceFile;
  readonly receiver: Expression | undefined;
  readonly typePosition: boolean;
}

export function detailsOf(name: HoverName | undefined): CompletionDetails {
  if (name === undefined) return {};
  const documentation = documentationSections(name);
  return {
    detail: name.signature,
    ...(documentation === '' ? {} : { documentation }),
  };
}

export const attributeDetails = (name: string): CompletionDetails =>
  detailsOf(attributeHover(name));

export const builtinValueDetails = (id: string): CompletionDetails =>
  detailsOf(builtinValueHover(id));

function detailsAt(place: CompletionPlace, name: string, symbol: () => Symbol | undefined) {
  const { view, sourceFile, typePosition } = place;
  if (typePosition) {
    const listed = isHiddenIn(sourceFile, name) ? symbol() : undefined;
    if (listed !== undefined && ambientDeclarationsOf(view, listed) === undefined) return {};
    return Object.hasOwn(TYPE_DOCS, name) ? detailsOf(typeNameHover(name)) : {};
  }
  const found = symbol();
  return found === undefined ? {} : detailsOf(builtinName({ view, sourceFile }, found));
}

export const entryDetails = (
  place: CompletionPlace,
  name: string,
  listed: Symbol | undefined,
): CompletionDetails => detailsAt(place, name, () => listed);

export const completionDetails = (place: CompletionPlace, name: string): CompletionDetails =>
  detailsAt(place, name, () =>
    place.receiver === undefined
      ? place.view.checker.resolveName(name, SymbolFlags.Value, place.sourceFile, false)
      : place.view.checker.getTypeAtLocation(place.receiver).getProperty(name),
  );
