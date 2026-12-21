import type { CompletionEntry } from "typescript/sync";
import type { Node } from "typescript/ast";
import type { ProgramView } from "../session/program-view.js";
import type { TypeshadeCompletionItem } from "../types.js";
import { builtinIdCompletions, isBuiltinIdLiteral } from "./builtin-ids.js";
import { contextAt } from "./completion-context.js";
import { kindOfCompletionEntry } from "./completion-kinds.js";
import { DECORATOR_NAMES } from "./decorator-names.js";
import { completionEntryFilter, labelOf } from "./entry-filter.js";
import {
  isAttributeSlot,
  isBindingPatternSlot,
  isExpressionSlot,
  isClassMemberSlot,
  isObjectLiteralNameSlot,
} from "./slot-kinds.js";
import { attributeItem, VECTOR_SNIPPET_ITEMS } from "./typeshade-items.js";

const COLLATOR = new Intl.Collator("en", {
  usage: "sort",
  sensitivity: "variant",
});

function byListOrder(a: CompletionEntry, b: CompletionEntry): number {
  return (
    COLLATOR.compare(a.sortText ?? "", b.sortText ?? "") ||
    COLLATOR.compare(a.name, b.name)
  );
}

function typeScriptCompletions(
  view: ProgramView,
  uri: string,
  offset: number,
  dropsClassMembers: boolean,
): TypeshadeCompletionItem[] {
  const sourceFile = view.sourceFile(uri);
  const result = view.languageService.getCompletionsAtPosition(
    view.paths.programPathOf(uri),
    offset,
    { includeSymbol: true },
  );
  if (sourceFile === undefined || result === undefined) return [];
  const keep = completionEntryFilter(
    view,
    sourceFile,
    offset,
    dropsClassMembers,
  );
  return [...result.entries]
    .sort(byListOrder)
    .filter(keep)
    .map((entry) => ({
      label: labelOf(entry),
      kind: kindOfCompletionEntry(entry),
      ...(entry.sortText === undefined ? {} : { sortText: entry.sortText }),
    }));
}

function dropsClassMembers(slot: Node): boolean {
  return (
    !isClassMemberSlot(slot) &&
    !isObjectLiteralNameSlot(slot) &&
    !isBindingPatternSlot(slot)
  );
}

export function getCompletions(
  view: ProgramView,
  uri: string,
  offset: number,
): readonly TypeshadeCompletionItem[] {
  const sourceFile = view.sourceFile(uri);
  if (sourceFile === undefined) return [];
  const context = contextAt(sourceFile, offset);
  if (context.kind === "comment")
    return typeScriptCompletions(view, uri, offset, false);
  if (context.kind === "string") {
    return isBuiltinIdLiteral(context.literal)
      ? builtinIdCompletions(sourceFile, context.literal, offset)
      : [];
  }
  if (isAttributeSlot(context.slot)) return DECORATOR_NAMES.map(attributeItem);
  const merged = new Map(
    typeScriptCompletions(
      view,
      uri,
      offset,
      dropsClassMembers(context.slot),
    ).map((item) => [item.label, item]),
  );
  if (isExpressionSlot(context.slot)) {
    for (const snippet of VECTOR_SNIPPET_ITEMS)
      merged.set(snippet.label, snippet);
  }
  return [...merged.values()];
}
