import type { Identifier, Node } from 'typescript/ast';
import {
  isIdentifier,
  isImportDeclaration,
  isShorthandPropertyAssignment,
  isStringLiteral,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Checker, Symbol } from 'typescript/sync';
import type { Declaration } from './declarations.js';

export const HUB_SHARE = 0.3;

export const HUB_MIN_DECLARATIONS = 8;

export interface ReferenceGraph {
  references: Set<number>[];
  imports: Set<string>[];
}

function importSpecifierOf(symbol: Symbol): string | undefined {
  if ((symbol.flags & SymbolFlags.Alias) === 0) return undefined;
  for (const declaration of symbol.declarations ?? []) {
    let node: Node | undefined = declaration;
    while (node !== undefined && !isImportDeclaration(node)) node = node.parent;
    if (node !== undefined && isStringLiteral(node.moduleSpecifier)) {
      return node.moduleSpecifier.text;
    }
  }
  return undefined;
}

function symbolOf(checker: Checker, identifier: Identifier): Symbol | undefined {
  const parent = identifier.parent;
  if (isShorthandPropertyAssignment(parent) && parent.name === identifier) {
    return checker.getShorthandAssignmentValueSymbol(parent);
  }
  return checker.getSymbolAtLocation(identifier);
}

export function referenceGraph(
  checker: Checker,
  declarations: readonly Declaration[],
): ReferenceGraph {
  const index = new Map<Symbol, number>();
  declarations.forEach((declaration, at) => {
    if (declaration.symbol !== undefined) index.set(declaration.symbol, at);
  });
  const references = declarations.map(() => new Set<number>());
  const imports = declarations.map(() => new Set<string>());
  declarations.forEach((declaration, from) => {
    const visit = (node: Node): void => {
      if (isIdentifier(node)) {
        const symbol = symbolOf(checker, node);
        const target = symbol === undefined ? undefined : index.get(symbol);
        if (target !== undefined && target !== from) references[from]!.add(target);
        const specifier = symbol === undefined ? undefined : importSpecifierOf(symbol);
        if (specifier !== undefined) imports[from]!.add(specifier);
      }
      node.forEachChild(visit);
    };
    declaration.nodes.forEach(visit);
  });
  return { references, imports };
}

export function hubsOf(graph: ReferenceGraph): Set<number> {
  const count = graph.references.length;
  const hubs = new Set<number>();
  if (count < HUB_MIN_DECLARATIONS) return hubs;
  const referencedBy = new Array<number>(count).fill(0);
  for (const targets of graph.references) {
    for (const target of targets) referencedBy[target] = (referencedBy[target] ?? 0) + 1;
  }
  referencedBy.forEach((total, at) => {
    if (total / (count - 1) > HUB_SHARE) hubs.add(at);
  });
  return hubs;
}
