import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  EnumDeclaration,
  FunctionDeclaration,
  InterfaceDeclaration,
  ModuleDeclaration,
  Node,
  SourceFile,
  TypeAliasDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  canHaveModifiers,
  isClassDeclaration,
  isEnumDeclaration,
  isExportAssignment,
  isExportDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isNamedExports,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { fileRunTable } from './source-file/run-state.js';
import { isHostDeclaration } from './host-functions/declaration.js';
import { isHostGlobalDeclaration } from './host-functions/global-declaration.js';
import { hostGlobalSites } from './host-functions/global-statements.js';

export type HostDeclared =
  | FunctionDeclaration
  | VariableDeclaration
  | EnumDeclaration
  | ClassDeclaration
  | InterfaceDeclaration
  | TypeAliasDeclaration
  | ModuleDeclaration;

export interface HostExport {
  readonly name: string;
  readonly decl?: HostDeclared;
  readonly missing?: 'reexport' | 'unknown' | 'hostSymbol' | 'hostGlobal';
}

const suppliedGlobal = (node: Node): boolean => isHostGlobalDeclaration(node);

const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  (canHaveModifiers(node) ? node.getModifiers() : undefined)?.some((m) => m.kind === kind) ?? false;

export function topLevelDeclarations(sf: SourceFile): Map<string, HostDeclared> {
  const out = new Map<string, HostDeclared>();
  for (const s of sf.statements) {
    if (isVariableStatement(s)) {
      for (const d of s.declarationList.declarations)
        if (isIdentifier(d.name) && !suppliedGlobal(d)) out.set(d.name.text, d);
    } else if (
      (isFunctionDeclaration(s) ||
        isEnumDeclaration(s) ||
        isClassDeclaration(s) ||
        isInterfaceDeclaration(s) ||
        isTypeAliasDeclaration(s) ||
        isModuleDeclaration(s)) &&
      s.name !== undefined &&
      isIdentifier(s.name)
    ) {
      if (!(isFunctionDeclaration(s) && s.body === undefined)) out.set(s.name.text, s);
    }
  }
  return out;
}

export function hostExportsOf(sf: SourceFile): HostExport[] {
  const local = topLevelDeclarations(sf);
  const supplied = new Set(sf.statements.filter(isHostDeclaration).map((s) => s.name!.text));
  const globals = new Set(hostGlobalSites(sf).map((s) => s.node.name.text));
  const absent = (name: string): NonNullable<HostExport['missing']> =>
    supplied.has(name) ? 'hostSymbol' : globals.has(name) ? 'hostGlobal' : 'unknown';
  const out: HostExport[] = [];
  const seen = new Set<string>();
  const add = (r: HostExport): void => {
    if (seen.has(r.name)) return;
    seen.add(r.name);
    out.push(r);
  };
  for (const s of sf.statements) {
    if (isExportDeclaration(s)) {
      if (s.moduleSpecifier !== undefined || s.exportClause === undefined) {
        if (s.exportClause !== undefined && isNamedExports(s.exportClause))
          for (const e of s.exportClause.elements) add({ name: e.name.text, missing: 'reexport' });
        continue;
      }
      if (isNamedExports(s.exportClause))
        for (const e of s.exportClause.elements) {
          const localName = (e.propertyName ?? e.name).text;
          const decl = local.get(localName);
          add(
            decl ? { name: e.name.text, decl } : { name: e.name.text, missing: absent(localName) },
          );
        }
      continue;
    }
    if (isExportAssignment(s)) continue;
    if (!hasModifier(s, SyntaxKind.ExportKeyword)) continue;
    const isDefault = hasModifier(s, SyntaxKind.DefaultKeyword);
    if (isVariableStatement(s)) {
      for (const d of s.declarationList.declarations)
        if (isIdentifier(d.name))
          add(
            suppliedGlobal(d)
              ? { name: d.name.text, missing: 'hostGlobal' }
              : { name: d.name.text, decl: d },
          );
      continue;
    }
    if (isDefault) continue;
    const name = (s as { name?: Node }).name;
    if (name !== undefined && isIdentifier(name)) {
      const decl = local.get(name.text);
      add(decl ? { name: name.text, decl } : { name: name.text, missing: absent(name.text) });
    }
  }
  return out;
}

const exportedCache = fileRunTable<ReadonlySet<Node>>();

export function hostExportedDeclarations(sf: SourceFile): ReadonlySet<Node> {
  let set = exportedCache.get(sf);
  if (set === undefined) {
    set = new Set(hostExportsOf(sf).flatMap((r) => (r.decl === undefined ? [] : [r.decl])));
    exportedCache.set(sf, set);
  }
  return set;
}
