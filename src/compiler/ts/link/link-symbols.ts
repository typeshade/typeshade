import { SyntaxKind } from 'typescript/ast';
import type {
  ExportSpecifier,
  Identifier,
  Node,
  ShorthandPropertyAssignment,
} from 'typescript/ast';
import { escapeLeadingUnderscores } from 'typescript/ast/utils';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import { hasImportCycle } from './import-cycle.js';
import type { LinkProject } from './link-project.js';
import { createLocalBinding } from './local-binding.js';
import { everyName, namesToQuery } from './queried-names.js';
import type { ProgramFile } from './types.js';

export interface LinkSymbols {
  symbolAt(node: Node): Symbol | undefined;
  prefetch(nodes: readonly Node[]): void;
  isLocal(id: Identifier): boolean;
  shorthandValueOf(node: ShorthandPropertyAssignment): Symbol | undefined;
  exportTargetOf(specifier: ExportSpecifier): Symbol | undefined;
  exportsOf(module: Symbol): readonly Symbol[];
  exportNamed(module: Symbol, name: string): Symbol | undefined;
  immediateAliasOf(symbol: Symbol): Symbol | undefined;
  resolveAlias(symbol: Symbol): Symbol | undefined;
  isModule(symbol: Symbol): boolean;
  declarationsOf(symbol: Symbol): readonly Node[];
  valuesInScope(file: ProgramFile): ReadonlyMap<string, Symbol>;
}

export function createLinkSymbols(link: LinkProject): LinkSymbols {
  const { project } = link;
  const checker = project.checker;
  // Why: in an import cycle the alias that the checker of TypeScript 7.1 gives for a module
  // namespace depends on the names it was asked before, so such a program asks for every name.
  const cyclic = hasImportCycle(link.files);
  const isLocal = cyclic ? (): boolean => false : createLocalBinding();
  const known = new Map<Node, Symbol | undefined>();
  const prefetch = (nodes: readonly Node[]): void => {
    const asked = nodes.filter((node) => !known.has(node));
    if (asked.length === 0) return;
    checker.getSymbolAtLocation(asked).forEach((symbol, index) => {
      known.set(asked[index]!, symbol);
    });
  };
  prefetch(cyclic ? everyName(link.files) : namesToQuery(link.files, isLocal));
  const ownedPaths = new Set(link.virtualFiles.programNames);
  const declarations = new Map<Symbol, readonly Node[]>();
  const scopes = new Map<ProgramFile, ReadonlyMap<string, Symbol>>();

  const declarationsOf = (symbol: Symbol): readonly Node[] => {
    let found = declarations.get(symbol);
    if (found === undefined) {
      found = symbol.declarations.flatMap((handle) => handle.resolve(project) ?? []);
      declarations.set(symbol, found);
    }
    return found;
  };

  return {
    prefetch,
    isLocal,
    symbolAt(node) {
      if (!known.has(node)) known.set(node, checker.getSymbolAtLocation(node));
      return known.get(node);
    },
    shorthandValueOf: (node) => checker.getShorthandAssignmentValueSymbol(node),
    exportTargetOf: (specifier) => checker.getExportSpecifierLocalTargetSymbol(specifier),
    exportsOf: (module) => checker.getExportsOfModule(module),
    exportNamed: (module, name) => module.getExports().get(escapeLeadingUnderscores(name)),
    immediateAliasOf: (symbol) => checker.getImmediateAliasedSymbol(symbol),
    resolveAlias(symbol) {
      if ((symbol.flags & SymbolFlags.Alias) === 0) return symbol;
      const target = checker.getAliasedSymbol(symbol);
      const first = target.declarations[0];
      return first !== undefined && ownedPaths.has(first.path) ? target : undefined;
    },
    isModule: (symbol) =>
      symbol.declarations.some((handle) => handle.kind === SyntaxKind.SourceFile),
    declarationsOf,
    valuesInScope(file) {
      let scope = scopes.get(file);
      if (scope === undefined) {
        scope = new Map(
          checker
            .getSymbolsInScope(file.sf, SymbolFlags.Value | SymbolFlags.Alias)
            .map((symbol) => [symbol.name, symbol]),
        );
        scopes.set(file, scope);
      }
      return scope;
    },
  };
}
