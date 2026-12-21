import ts from 'typescript';
import { TYPE_DOCS } from '../docs.js';
import { attributeHover, builtinValueHover, typeNameHover } from '../hover/ambient-names.js';
import { builtinName } from '../hover/builtin-hover.js';
import type { HoverName } from '../hover/name-model.js';
import { documentationSections } from '../hover/render-name.js';

export interface CompletionDetails {
  readonly detail?: string;
  readonly documentation?: string;
}

export interface CompletionPlace {
  readonly checker: ts.TypeChecker;
  readonly sourceFile: ts.SourceFile;
  readonly receiver: ts.Expression | undefined;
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

export function completionDetails(place: CompletionPlace, name: string): CompletionDetails {
  const { checker, sourceFile, receiver, typePosition } = place;
  if (typePosition) {
    return Object.hasOwn(TYPE_DOCS, name) ? detailsOf(typeNameHover(name)) : {};
  }
  const symbol =
    receiver === undefined
      ? checker.resolveName(name, sourceFile, ts.SymbolFlags.Value, false)
      : checker.getTypeAtLocation(receiver).getProperty(name);
  return symbol === undefined ? {} : detailsOf(builtinName({ checker, sourceFile }, symbol));
}
