import { SyntaxKind } from 'typescript/ast';
import type {
  ExportSpecifier,
  Identifier,
  Node,
  ShorthandPropertyAssignment,
} from 'typescript/ast';
import { isExportDeclaration, isImportDeclaration } from 'typescript/ast/is';
import { escapeLeadingUnderscores } from 'typescript/ast/utils';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import { declarationOf } from '../lower/closures.js';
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
  memberTaken(binding: Identifier): Symbol | undefined;
  memberNamed(owner: Symbol, name: string): Symbol | undefined;
  valueAt(name: Identifier): Symbol | undefined;
  declarationRead(name: Identifier): Node | undefined;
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
  const values = new Map<Identifier, Symbol | undefined>();

  const declarationsOf = (symbol: Symbol): readonly Node[] => {
    let found = declarations.get(symbol);
    if (found === undefined) {
      found = symbol.declarations.flatMap((handle) => handle.resolve(project) ?? []);
      declarations.set(symbol, found);
    }
    return found;
  };

  const symbolAt = (node: Node): Symbol | undefined => {
    if (!known.has(node)) known.set(node, checker.getSymbolAtLocation(node));
    return known.get(node);
  };
  const exportsOf = (module: Symbol): readonly Symbol[] => {
    let found = moduleExports.get(module);
    if (found === undefined) {
      found = checker.getExportsOfModule(module);
      moduleExports.set(module, found);
    }
    return found;
  };
  const exportNamed = (module: Symbol, name: string) =>
    module.getExports().get(escapeLeadingUnderscores(name));
  const valueSeenFrom = (name: Identifier): Symbol | undefined => {
    const own = (declarationOf(name) as { readonly name?: Node } | undefined)?.name;
    const meaning = SymbolFlags.Value | SymbolFlags.Alias;
    return own === undefined
      ? checker.resolveName(name.text, meaning, name.getSourceFile(), true)
      : symbolAt(own);
  };

  const resolveAlias = (symbol: Symbol): Symbol | undefined => {
    if ((symbol.flags & SymbolFlags.Alias) === 0) return symbol;
    const target = checker.getAliasedSymbol(symbol);
    const first = target.declarations[0];
    return first !== undefined && ownedPaths.has(first.path) ? target : undefined;
  };

  return {
    symbolAt,
    shorthandValueOf: (node) => checker.getShorthandAssignmentValueSymbol(node),
    exportTargetOf: (specifier) => checker.getExportSpecifierLocalTargetSymbol(specifier),
    exportsOf,
    exportNamed,
    memberTaken(binding) {
      const type = checker.getTypeAtLocation(binding.parent.parent);
      return type && checker.getPropertyOfType(type, binding.text);
    },
    memberNamed: (owner, name) =>
      exportNamed(owner, name) ?? exportsOf(owner).find((e) => e.name === name),
    immediateAliasOf: (symbol) => checker.getImmediateAliasedSymbol(symbol),
    resolveAlias,
    isModule: (symbol) =>
      symbol.declarations.some((handle) => handle.kind === SyntaxKind.SourceFile),
    declarationsOf,
    declarationRead(name) {
      const read = symbolAt(name);
      const target = read && resolveAlias(read);
      return target && declarationsOf(target)[0];
    },
    valueAt(name) {
      if (!values.has(name)) values.set(name, valueSeenFrom(name));
      return values.get(name);
    },
  };
}
