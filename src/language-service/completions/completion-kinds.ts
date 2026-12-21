import { CompletionItemKind, SymbolFlags } from "typescript/sync";
import type { CompletionEntry } from "typescript/sync";
import type { TypeshadeCompletionKind } from "../types.js";

const KIND_OF_ITEM: Readonly<
  Partial<Record<CompletionItemKind, TypeshadeCompletionKind>>
> = {
  [CompletionItemKind.Keyword]: "keyword",
  [CompletionItemKind.Method]: "function",
  [CompletionItemKind.Function]: "function",
  [CompletionItemKind.Class]: "type",
  [CompletionItemKind.Interface]: "type",
  [CompletionItemKind.Enum]: "type",
  [CompletionItemKind.Field]: "field",
  [CompletionItemKind.Property]: "field",
};

const SHOWN_AS_VARIABLE =
  SymbolFlags.Accessor | SymbolFlags.TypeParameter | SymbolFlags.EnumMember;

export function kindOfCompletionEntry(
  entry: CompletionEntry,
): TypeshadeCompletionKind {
  const flags = entry.symbol?.flags ?? 0;
  if (flags & SymbolFlags.Alias) return "type";
  if (flags & SHOWN_AS_VARIABLE) return "variable";
  return (
    (entry.kind === undefined ? undefined : KIND_OF_ITEM[entry.kind]) ??
    "variable"
  );
}
