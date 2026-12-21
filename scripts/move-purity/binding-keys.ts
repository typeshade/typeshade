import type { Declaration, Identifier, Node, StringLiteral } from 'typescript/ast';
import {
  findAncestor,
  isExportDeclaration,
  isExportSpecifier,
  isIdentifier,
  isImportClause,
  isImportDeclaration,
  isImportSpecifier,
  isNamespaceExport,
  isShorthandPropertyAssignment,
  isSourceFile,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import type { Side } from './side-program.js';
import { analyzeSource, type Unit } from './units.js';

interface Bindings {
  readonly texts: string[];
  readonly keys: string[];
}

export interface Keyer {
  keyOfSymbol(symbol: Symbol | undefined, text: string, self?: Node): string;
  symbolAt(identifier: Identifier): Symbol | undefined;
  unitBindings(unit: Unit): Bindings;
  exportKeys(path: string): Map<string, string> | undefined;
}

const NODE_MODULES = '/node_modules/';

export function identifiersOf(node: Node): Identifier[] {
  const found: Identifier[] = [];
  const visit = (current: Node): void => {
    if (isIdentifier(current)) found.push(current);
    current.forEachChild(visit);
  };
  visit(node);
  return found;
}

function topLevelOf(node: Node): Node {
  let current = node;
  while (current.parent && !isSourceFile(current.parent)) current = current.parent;
  return current;
}

function isTypeOnlyExport(declaration: Declaration | undefined): boolean {
  if (!declaration) return false;
  if (isExportSpecifier(declaration)) {
    return declaration.isTypeOnly || declaration.parent.parent.isTypeOnly;
  }
  if (isNamespaceExport(declaration)) return declaration.parent.isTypeOnly;
  return false;
}

export function createKeyer(
  side: Side,
  instanceId: (unit: Unit) => string,
  fileId: (path: string) => string = (path) => path,
): Keyer {
  const { checker } = side;
  const resolve = (symbol: Symbol): Symbol => {
    let current = symbol;
    for (let step = 0; step < 32 && current.flags & SymbolFlags.Alias; step += 1) {
      current = checker.getAliasedSymbol(current);
    }
    return current;
  };

  const externalName = (fileName: string): string => {
    const at = fileName.lastIndexOf(NODE_MODULES);
    if (at >= 0) return fileName.slice(at + NODE_MODULES.length);
    return fileName.startsWith(`${side.root}/`) ? fileName.slice(side.root.length + 1) : fileName;
  };

  const keyOfDeclaration = (declaration: Declaration, name: string, self?: Node): string => {
    const source = declaration.getSourceFile();
    const top = topLevelOf(declaration);
    if (self !== undefined && top === self) return 'self';
    const path = side.pathOf(source.fileName);
    if (path === undefined) return `ext:${externalName(source.fileName)}:${name}`;
    const unit = analyzeSource(source, path).byNode.get(top);
    return unit ? `${instanceId(unit)}:${name}` : `file:${path}:${name}`;
  };

  const unresolvedImportKey = (symbol: Symbol): string | undefined => {
    if (!(symbol.flags & SymbolFlags.Alias)) return undefined;
    const target = checker.getAliasedSymbol(symbol);
    if (target.declarations?.length || target.name !== 'unknown') return undefined;
    const declaration = symbol.declarations?.[0];
    if (!declaration) return undefined;
    const owner = findAncestor(
      declaration,
      (n) => isImportDeclaration(n) || isExportDeclaration(n),
    );
    const specifier =
      owner && (isImportDeclaration(owner) || isExportDeclaration(owner))
        ? (owner.moduleSpecifier as StringLiteral | undefined)?.text
        : undefined;
    if (specifier === undefined) return undefined;
    let imported = '*';
    if (isImportSpecifier(declaration) || isExportSpecifier(declaration)) {
      imported = (declaration.propertyName ?? declaration.name).text;
    } else if (isImportClause(declaration)) imported = 'default';
    return `import:${specifier}#${imported}`;
  };

  const keyOfSymbol = (symbol: Symbol | undefined, text: string, self?: Node): string => {
    if (!symbol) return `global:${text}`;
    const unresolved = unresolvedImportKey(symbol);
    if (unresolved !== undefined) return unresolved;
    const resolved = resolve(symbol);
    const declaration = resolved.declarations?.[0];
    if (!declaration) {
      return resolved.name === 'unknown' ? `unresolved:${text}` : `nodecl:${resolved.name}`;
    }
    if (isSourceFile(declaration)) {
      const path = side.pathOf(declaration.fileName);
      return path === undefined
        ? `ext:${externalName(declaration.fileName)}`
        : `module:${fileId(path)}`;
    }
    return keyOfDeclaration(declaration, resolved.name, self);
  };

  const symbolAt = (identifier: Identifier): Symbol | undefined => {
    const parent = identifier.parent;
    if (isShorthandPropertyAssignment(parent) && parent.name === identifier) {
      return (
        checker.getShorthandAssignmentValueSymbol(parent) ?? checker.getSymbolAtLocation(identifier)
      );
    }
    if (isExportSpecifier(parent) && !parent.parent.parent.moduleSpecifier) {
      return checker.getExportSpecifierLocalTargetSymbol(parent);
    }
    return checker.getSymbolAtLocation(identifier);
  };

  const unitBindings = (unit: Unit): Bindings => {
    const identifiers = identifiersOf(unit.node);
    return {
      texts: identifiers.map((id) => id.text),
      keys: identifiers.map((id) => keyOfSymbol(symbolAt(id), id.text, unit.node)),
    };
  };

  const exportKeys = (path: string): Map<string, string> | undefined => {
    const source = side.sourceOf(path);
    if (!source) return undefined;
    const surface = new Map<string, string>();
    const moduleSymbol = checker.getSymbolAtLocation(source);
    if (!moduleSymbol) return surface;
    for (const exported of checker.getExportsOfModule(moduleSymbol)) {
      const resolved = resolve(exported);
      const typeOnly = isTypeOnlyExport(exported.declarations?.[0]);
      const kind = [
        resolved.flags & SymbolFlags.Value && !typeOnly ? 'v' : '',
        resolved.flags & SymbolFlags.Type ? 't' : '',
        resolved.flags & SymbolFlags.Namespace && !typeOnly ? 'n' : '',
      ].join('');
      surface.set(exported.name, `${kind}|${keyOfSymbol(exported, exported.name)}`);
    }
    return surface;
  };

  return { keyOfSymbol, symbolAt, unitBindings, exportKeys };
}
