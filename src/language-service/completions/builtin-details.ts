import type { Expression, SourceFile } from 'typescript/ast';
import { SymbolFlags, type Symbol } from 'typescript/sync';
import { TYPE_DOCS } from '../docs.js';
import { attributeHover, builtinValueHover, typeNameHover } from '../hover/ambient-names.js';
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

export function completionDetails(
  place: CompletionPlace,
  name: string,
  listed?: Symbol,
): CompletionDetails {
  const { view, sourceFile, receiver, typePosition } = place;
  if (typePosition) {
    return Object.hasOwn(TYPE_DOCS, name) ? detailsOf(typeNameHover(name)) : {};
  }
  const symbol =
    listed ??
    (receiver === undefined
      ? view.checker.resolveName(name, SymbolFlags.Value, sourceFile, false)
      : view.checker.getTypeAtLocation(receiver).getProperty(name));
  return symbol === undefined ? {} : detailsOf(builtinName({ view, sourceFile }, symbol));
}
