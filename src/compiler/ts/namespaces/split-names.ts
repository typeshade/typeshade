// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { ModuleDeclaration, Node, SourceFile, Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { eachNamespaceStatement, isExported, namespaceMemberName } from '../namespaces.js';

interface Declared {
  readonly name: Node;
  readonly written: string;
  readonly block: Node;
  readonly exported: boolean;
}

function namesOf(stmt: Statement): readonly Node[] {
  if (isVariableStatement(stmt)) return stmt.declarationList.declarations.map((d) => d.name);
  if (isFunctionDeclaration(stmt)) return stmt.body && stmt.name ? [stmt.name] : [];
  if (isClassDeclaration(stmt) || isEnumDeclaration(stmt)) return stmt.name ? [stmt.name] : [];
  return [];
}

function namespacesAround(stmt: Statement): readonly ModuleDeclaration[] {
  const out: ModuleDeclaration[] = [];
  for (let at: Node = stmt.parent; at.kind !== SyntaxKind.SourceFile; at = at.parent) {
    if (isModuleDeclaration(at)) out.unshift(at);
  }
  return out;
}

const exportedThrough = (stmt: Statement, around: readonly ModuleDeclaration[]): boolean =>
  isExported(stmt) && around.slice(1).every((n) => isExported(n) || isModuleDeclaration(n.parent));

const SPLIT = new WeakSet<TsCompilerDiagnostic>();

export function dropRestatedDuplicates(diagnostics: TsCompilerDiagnostic[]): void {
  const split = diagnostics.filter((d) => SPLIT.has(d));
  if (split.length === 0) return;
  const restates = (d: TsCompilerDiagnostic): boolean =>
    d.code === TS_CODES.DUPLICATE_SYMBOL &&
    split.some((s) => s.start >= d.start && s.start <= d.start + d.length);
  diagnostics.splice(0, diagnostics.length, ...diagnostics.filter((d) => !restates(d)));
}

export function refuseSplitNamespaceNames(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const seen = new Map<string, Declared>();
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    if (prefix === '') return;
    const around = namespacesAround(stmt);
    const namespace = around.map((n) => n.name.getText(sourceFile)).join('.');
    const exported = exportedThrough(stmt, around);
    for (const name of namesOf(stmt)) {
      if (!isIdentifier(name)) continue;
      const emitted = namespaceMemberName(prefix, name.text);
      const here = { name, written: `${namespace}.${name.text}`, block: stmt.parent, exported };
      const first = seen.get(emitted);
      if (first === undefined) {
        seen.set(emitted, here);
      } else if (first.block !== here.block && !(first.exported && here.exported)) {
        const said = makeDiagnostic(
          sourceFile,
          name,
          `"${here.written}" is declared in two blocks of "namespace ${namespace}", and not both ` +
            `are exported, so they are two names. A shader with both is not supported yet. ` +
            `Rename one of them.`,
          TS_CODES.TOP_LEVEL,
        );
        SPLIT.add(said);
        diagnostics.push(said);
      }
    }
  });
}
