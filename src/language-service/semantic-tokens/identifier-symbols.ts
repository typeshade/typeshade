import type { Identifier, Node, SourceFile } from "typescript/ast";
import {
  isIdentifier,
  isImportClause,
  isImportSpecifier,
  isNamespaceImport,
} from "typescript/ast/is";
import { SymbolFlags } from "typescript/sync";
import type { Symbol } from "typescript/sync";
import type { ProgramView } from "../session/program-view.js";
import { touchesWindow, type TextWindow } from "./token-draft.js";

const NUMERIC_GLOBALS: ReadonlySet<string> = new Set(["Infinity", "NaN"]);

function isImportBinding(identifier: Identifier): boolean {
  const parent = identifier.parent;
  return (
    isImportClause(parent) ||
    isImportSpecifier(parent) ||
    isNamespaceImport(parent)
  );
}

export function collectIdentifiers(
  sourceFile: SourceFile,
  window: TextWindow,
): Identifier[] {
  const identifiers: Identifier[] = [];
  const visit = (node: Node): void => {
    if (!touchesWindow(node.pos, node.end, window) || node.end === node.pos)
      return;
    if (
      isIdentifier(node) &&
      !isImportBinding(node) &&
      !NUMERIC_GLOBALS.has(node.text)
    ) {
      identifiers.push(node);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return identifiers;
}

export function symbolsOf(
  view: ProgramView,
  identifiers: readonly Identifier[],
): (Symbol | undefined)[] {
  if (identifiers.length === 0) return [];
  const { checker, api } = view;
  const symbols = checker.getSymbolAtLocation(identifiers);
  const aliased = symbols.flatMap((symbol, index) =>
    symbol !== undefined && symbol.flags & SymbolFlags.Alias ? [index] : [],
  );
  if (aliased.length === 0) return symbols;
  const targets = api.batch(
    ...aliased.map((index) => checker.getAliasedSymbol.gen(symbols[index]!)),
  );
  aliased.forEach((index, order) => {
    symbols[index] = targets[order];
  });
  return symbols;
}
