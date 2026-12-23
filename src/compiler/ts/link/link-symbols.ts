import { SyntaxKind } from 'typescript/ast';
import type { ExportSpecifier, Node, ShorthandPropertyAssignment } from 'typescript/ast';
import { isExportDeclaration, isImportDeclaration } from 'typescript/ast/is';
import { escapeLeadingUnderscores } from 'typescript/ast/utils';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import { identifiersIn } from './identifiers.js';
import type { LinkProject } from './link-project.js';
import type { ProgramFile } from './types.js';

export interface LinkSymbols {
  symbolAt(node: Node): Symbol | undefined;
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

function namesToQuery(files: readonly ProgramFile[]): Node[] {
  const nodes: Node[] = [];
  for (const file of files) {
    for (const statement of file.sf.statements) {
      nodes.push(...identifiersIn(statement));
      if (isImportDeclaration(statement) || isExportDeclaration(statement)) {
        if (statement.moduleSpecifier !== undefined) nodes.push(statement.moduleSpecifier);
      }
    }
  }
  return nodes;
}

export function createLinkSymbols(link: LinkProject): LinkSymbols {
  const { project } = link;
  const checker = project.checker;
  const queried = namesToQuery(link.files);
  const known = new Map<Node, Symbol | undefined>();
  checker.getSymbolAtLocation(queried).forEach((symbol, index) => {
    known.set(queried[index]!, symbol);
  });
  const ownedPaths = new Set(link.virtualFiles.programNames);
  const declarations = new Map<Symbol, readonly Node[]>();
  const moduleExports = new Map<Symbol, readonly Symbol[]>();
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
    symbolAt(node) {
      if (!known.has(node)) known.set(node, checker.getSymbolAtLocation(node));
      return known.get(node);
    },
    shorthandValueOf: (node) => checker.getShorthandAssignmentValueSymbol(node),
    exportTargetOf: (specifier) => checker.getExportSpecifierLocalTargetSymbol(specifier),
    exportsOf(module) {
      let found = moduleExports.get(module);
      if (found === undefined) {
        found = checker.getExportsOfModule(module);
        moduleExports.set(module, found);
      }
      return found;
    },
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
