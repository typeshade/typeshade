import type { Identifier, Node, SourceFile, Statement } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isExportDeclaration,
  isIdentifier,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isNamedExports,
  isNamedImports,
  isNamespaceExport,
  isNamespaceImport,
  isPropertyAccessExpression,
  isQualifiedName,
} from 'typescript/ast/is';
import { identifiersIn, isUse } from './identifiers.js';
import type { LocalBinding } from './local-binding.js';
import { declaredNames, hasModifier } from './statements.js';
import type { ProgramFile } from './types.js';

function specifierNamesOf(statement: Statement): Identifier[] {
  const out: Node[] = [];
  if (isImportDeclaration(statement)) {
    const clause = statement.importClause;
    if (clause?.name !== undefined) out.push(clause.name);
    const bindings = clause?.namedBindings;
    if (bindings !== undefined) {
      if (isNamespaceImport(bindings)) out.push(bindings.name);
      else if (isNamedImports(bindings)) out.push(...bindings.elements.map((e) => e.name));
    }
  } else if (isExportDeclaration(statement) && statement.exportClause !== undefined) {
    if (isNamedExports(statement.exportClause)) {
      out.push(...statement.exportClause.elements.map((e) => e.propertyName ?? e.name));
    }
  }
  return out.filter((node): node is Identifier => isIdentifier(node));
}

function namespaceNamesOf(files: readonly ProgramFile[]): ReadonlySet<string> {
  const names = new Set<string>();
  const renames: (readonly [string, string])[] = [];
  for (const file of files) {
    for (const s of file.sf.statements) {
      const clause = isImportDeclaration(s)
        ? s.importClause?.namedBindings
        : isExportDeclaration(s)
          ? s.exportClause
          : undefined;
      if (clause === undefined) continue;
      if (isNamespaceImport(clause) || isNamespaceExport(clause)) {
        names.add(clause.name.text);
      } else if (isNamedImports(clause) || isNamedExports(clause)) {
        for (const e of clause.elements) {
          if (e.propertyName !== undefined) renames.push([e.propertyName.text, e.name.text]);
        }
      }
    }
  }
  for (let size = -1; size !== names.size;) {
    size = names.size;
    for (const [from, to] of renames) if (names.has(from)) names.add(to);
  }
  return names;
}

function isNamespaceMember(id: Identifier, namespaces: ReadonlySet<string>): boolean {
  const p = id.parent;
  const left =
    isPropertyAccessExpression(p) && p.name === id
      ? p.expression
      : isQualifiedName(p) && p.right === id
        ? p.left
        : undefined;
  return left !== undefined && isIdentifier(left) && namespaces.has(left.text);
}

function entryExportNames(sf: SourceFile): Identifier[] {
  return sf.statements
    .filter(
      (s) => hasModifier(s, SyntaxKind.ExportKeyword) && !hasModifier(s, SyntaxKind.DefaultKeyword),
    )
    .flatMap(declaredNames);
}

export function namesToQuery(files: readonly ProgramFile[], isLocal: LocalBinding): Node[] {
  const nodes = new Set<Node>(entryExportNames(files[0]!.sf));
  const namespaces = namespaceNamesOf(files);
  for (const file of files) {
    for (const statement of file.sf.statements) {
      if (isImportDeclaration(statement) || isExportDeclaration(statement)) {
        for (const id of specifierNamesOf(statement)) nodes.add(id);
        if (statement.moduleSpecifier !== undefined) nodes.add(statement.moduleSpecifier);
        if (isImportDeclaration(statement) || statement.moduleSpecifier !== undefined) continue;
      }
      if (isImportEqualsDeclaration(statement)) continue;
      for (const id of identifiersIn(statement)) {
        if (isUse(id) ? !isLocal(id) : isNamespaceMember(id, namespaces)) nodes.add(id);
      }
    }
  }
  return [...nodes];
}

export function everyName(files: readonly ProgramFile[]): Node[] {
  return files.flatMap((file) =>
    file.sf.statements.flatMap((statement) => [
      ...identifiersIn(statement),
      ...((isImportDeclaration(statement) || isExportDeclaration(statement)) &&
      statement.moduleSpecifier !== undefined
        ? [statement.moduleSpecifier]
        : []),
    ]),
  );
}

export function mayReferTo(names: ReadonlySet<string>, id: Identifier): boolean {
  return names.has(id.text);
}
