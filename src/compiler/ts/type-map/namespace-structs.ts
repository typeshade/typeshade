import { SyntaxKind } from 'typescript/ast';
import type { EntityName, SourceFile, Statement, TypeNode } from 'typescript/ast';
import {
  isClassDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';

export function dottedTypeName(name: EntityName): string | undefined {
  const parts: string[] = [];
  let node: EntityName = name;
  for (;;) {
    if (isIdentifier(node)) {
      parts.unshift(node.text);
      return parts.join('_');
    }
    parts.unshift(node.right.text);
    node = node.left;
  }
}

interface NamespaceStructs {
  readonly flattened: ReadonlySet<string>;
  readonly short: ReadonlyMap<string, string[]>;
  readonly topLevel: ReadonlySet<string>;
  readonly types: ReadonlySet<string>;
}

const NS_STRUCT_CACHE = fileRunTable<NamespaceStructs>();

export function namespaceStructsOf(sourceFile: SourceFile): NamespaceStructs {
  const hit = NS_STRUCT_CACHE.get(sourceFile);
  if (hit) return hit;
  const flattened = new Set<string>();
  const short = new Map<string, string[]>();
  const topLevel = new Set<string>();
  const types = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (isClassDeclaration(stmt) && stmt.name) topLevel.add(stmt.name.text);
    if (isInterfaceDeclaration(stmt)) topLevel.add(stmt.name.text);
    if (isTypeAliasDeclaration(stmt)) topLevel.add(stmt.name.text);
  }
  const walk = (statements: readonly Statement[], prefix: string): void => {
    for (const stmt of statements) {
      if (isModuleDeclaration(stmt) && stmt.body) {
        const inner = prefix === '' ? stmt.name.text : `${prefix}_${stmt.name.text}`;
        if (isModuleBlock(stmt.body)) walk(stmt.body.statements, inner);
        else if (isModuleDeclaration(stmt.body)) walk([stmt.body], inner);
        continue;
      }
      if (prefix !== '' && (isInterfaceDeclaration(stmt) || isTypeAliasDeclaration(stmt))) {
        types.add(`${prefix}_${stmt.name.text}`);
      }
      if (prefix === '' || !isClassDeclaration(stmt) || !stmt.name) continue;
      const full = `${prefix}_${stmt.name.text}`;
      flattened.add(full);
      const prior = short.get(stmt.name.text);
      if (prior) prior.push(full);
      else short.set(stmt.name.text, [full]);
    }
  };
  walk(sourceFile.statements, '');
  const value: NamespaceStructs = { flattened, short, topLevel, types };
  NS_STRUCT_CACHE.set(sourceFile, value);
  return value;
}

export function isKeywordTypeSyntax(node: TypeNode): boolean {
  switch (node.kind) {
    case SyntaxKind.AnyKeyword:
    case SyntaxKind.UnknownKeyword:
    case SyntaxKind.StringKeyword:
    case SyntaxKind.VoidKeyword:
    case SyntaxKind.NeverKeyword:
    case SyntaxKind.ObjectKeyword:
    case SyntaxKind.BigIntKeyword:
    case SyntaxKind.SymbolKeyword:
    case SyntaxKind.UndefinedKeyword:
    case SyntaxKind.NullKeyword:
      return true;
    default:
      return false;
  }
}
