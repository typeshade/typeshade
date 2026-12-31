import { SymbolFlags } from 'typescript/sync';
import type { CompletionEntry } from 'typescript/sync';
import { ambientDeclarationsOf } from '../hover/ambient-declarations.js';
import { isHiddenIn } from '../hover/library-type.js';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isExpressionWithTypeArguments,
  isSourceFile,
  isStatement,
  isTypeNode,
} from 'typescript/ast/is';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeCompletionItem } from '../types.js';
import { builtinIdCompletions, isBuiltinIdLiteral } from './builtin-ids.js';
import { contextAt } from './completion-context.js';
import { kindOfCompletionEntry } from './completion-kinds.js';
import { completionDetails, entryDetails, type CompletionPlace } from './builtin-details.js';
import { completionEntryFilter, labelOf } from './entry-filter.js';
import { receiverAt } from './member-receiver.js';
import { slotAt } from './slot-at.js';
import { wantsAutoImports, withoutCaseSnippets } from './case-snippets.js';
import {
  isAttributeSlot,
  isBindingPatternSlot,
  isExpressionSlot,
  isClassMemberSlot,
  isObjectLiteralNameSlot,
} from './slot-kinds.js';
import { attributeItems, VECTOR_SNIPPETS, vectorSnippetItem } from './typeshade-items.js';

const COLLATOR = new Intl.Collator('en', {
  usage: 'sort',
  sensitivity: 'variant',
});

function byListOrder(a: CompletionEntry, b: CompletionEntry): number {
  return COLLATOR.compare(a.sortText ?? '', b.sortText ?? '') || COLLATOR.compare(a.name, b.name);
}

function isTypePosition(sourceFile: SourceFile, offset: number): boolean {
  for (let n: Node | undefined = slotAt(sourceFile, offset); n !== undefined; n = n.parent) {
    if (isTypeNode(n) || isExpressionWithTypeArguments(n)) return true;
    if (isStatement(n) || isSourceFile(n)) return false;
  }
  return false;
}

function placeAt(view: ProgramView, sourceFile: SourceFile, offset: number): CompletionPlace {
  return {
    view,
    sourceFile,
    receiver: receiverAt(sourceFile, offset),
    typePosition: isTypePosition(sourceFile, offset),
  };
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
  const keep = completionEntryFilter(view, sourceFile, offset, dropsClassMembers);
  const place = placeAt(view, sourceFile, offset);
  return [...result.entries]
    .sort(byListOrder)
    .filter(keep)
    .map((entry) => ({
      label: labelOf(entry),
      kind: kindOfCompletionEntry(entry),
      ...(entry.sortText === undefined ? {} : { sortText: entry.sortText }),
      ...entryDetails(place, entry.name, entry.symbol),
    }));
}

function declaresValue(view: ProgramView, sourceFile: SourceFile, name: string): boolean {
  if (!isHiddenIn(sourceFile, name)) return false;
  const value = view.checker.resolveName(name, SymbolFlags.Value, sourceFile, false);
  return value !== undefined && ambientDeclarationsOf(view, value) === undefined;
}

function dropsClassMembers(slot: Node): boolean {
  return !isClassMemberSlot(slot) && !isObjectLiteralNameSlot(slot) && !isBindingPatternSlot(slot);
}

export function getCompletions(
  view: ProgramView,
  uri: string,
  offset: number,
): readonly TypeshadeCompletionItem[] {
  try {
    return completionsIn(view, uri, offset);
  } catch (error) {
    const read = wantsAutoImports(error) && withoutCaseSnippets(view.sourceFile(uri), offset);
    if (!read) throw error;
    return view.edited(uri, read.text, (edited) => completionsIn(edited, uri, read.offset));
  }
}

function completionsIn(
  view: ProgramView,
  uri: string,
  offset: number,
): readonly TypeshadeCompletionItem[] {
  const sourceFile = view.sourceFile(uri);
  if (sourceFile === undefined) return [];
  const context = contextAt(sourceFile, offset);
  if (context.kind === 'comment') return typeScriptCompletions(view, uri, offset, false);
  if (context.kind === 'string') {
    return isBuiltinIdLiteral(context.literal)
      ? builtinIdCompletions(sourceFile, context.literal, offset)
      : [];
  }
  if (isAttributeSlot(context.slot)) return attributeItems(sourceFile, context.slot, offset);
  const merged = new Map(
    typeScriptCompletions(view, uri, offset, dropsClassMembers(context.slot)).map((item) => [
      item.label,
      item,
    ]),
  );
  if (isExpressionSlot(context.slot)) {
    const place = { ...placeAt(view, sourceFile, offset), receiver: undefined };
    for (const snippet of VECTOR_SNIPPETS) {
      if (declaresValue(view, sourceFile, snippet.label)) continue;
      merged.set(
        snippet.label,
        vectorSnippetItem(snippet, completionDetails(place, snippet.label)),
      );
    }
  }
  return [...merged.values()];
}
