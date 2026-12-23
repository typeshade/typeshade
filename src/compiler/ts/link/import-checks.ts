import type {
  Expression,
  Identifier,
  ImportSpecifier,
  ExportSpecifier,
  StringLiteral,
} from 'typescript/ast';
import {
  isExportDeclaration,
  isImportDeclaration,
  isNamedExports,
  isNamedImports,
  isNamespaceImport,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { unknownNameSentence } from '../unknown-names.js';
import { refuseImportedHostNames } from './host-clash.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { LinkProject } from './link-project.js';
import type { LinkSymbols } from './link-symbols.js';
import { declaredNames } from './statements.js';

function deadImportBindings(link: LinkProject, symbols: LinkSymbols): Set<Symbol> {
  const dead = new Set<Symbol>();
  for (const f of link.files) {
    for (const s of f.sf.statements) {
      if (!isImportDeclaration(s) || s.importClause === undefined) continue;
      const clause = s.importClause;
      const bound: Identifier[] = [];
      if (clause.name !== undefined) bound.push(clause.name);
      const nb = clause.namedBindings;
      if (nb !== undefined) {
        if (isNamespaceImport(nb)) bound.push(nb.name);
        else for (const e of nb.elements) bound.push(e.name);
      }
      const whole = link.refused.has(s);
      if (link.plain.has(s)) continue;
      for (const id of bound) {
        const sym = symbols.symbolAt(id);
        if (sym === undefined) continue;
        if (whole || id === clause.name) dead.add(sym);
      }
    }
  }
  return dead;
}

export function refuseUnknownExports(
  link: LinkProject,
  symbols: LinkSymbols,
  dead: Set<Symbol>,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const exportedNames = (moduleSpecifier: Expression): string[] => {
    const moduleSymbol = symbols.symbolAt(moduleSpecifier);
    if (moduleSymbol === undefined) return [];
    return symbols
      .exportsOf(moduleSymbol)
      .map((e) => e.name)
      .filter((n) => n !== 'default');
  };
  for (const f of link.files) {
    for (const s of f.sf.statements) {
      let specifiers: readonly (ImportSpecifier | ExportSpecifier)[] = [];
      let moduleSpecifier: Expression | undefined;
      if (
        isImportDeclaration(s) &&
        !link.refused.has(s) &&
        !link.plain.has(s) &&
        s.importClause?.namedBindings !== undefined &&
        isNamedImports(s.importClause.namedBindings)
      ) {
        specifiers = s.importClause.namedBindings.elements;
        moduleSpecifier = s.moduleSpecifier;
      } else if (
        isExportDeclaration(s) &&
        !link.refused.has(s) &&
        s.moduleSpecifier !== undefined &&
        s.exportClause !== undefined &&
        isNamedExports(s.exportClause)
      ) {
        specifiers = s.exportClause.elements;
        moduleSpecifier = s.moduleSpecifier;
      }
      if (moduleSpecifier === undefined || specifiers.length === 0) continue;
      const exported = exportedNames(moduleSpecifier);
      const specText = (moduleSpecifier as StringLiteral).text;
      const targetFile = link.importedBy(f, specText);
      for (const spec of specifiers) {
        const imported = (spec.propertyName ?? spec.name).text;
        if (exported.includes(imported)) continue;
        const declaresIt =
          targetFile?.sf.statements.some((t) =>
            declaredNames(t).some((n) => n.text === imported),
          ) ?? false;
        diagnostics.push(
          diagnosticInFile(
            f,
            spec.propertyName ?? spec.name,
            declaresIt
              ? `"${specText}" declares "${imported}" and does not export it. Export it there, or ` +
                  `declare what you need in this file.`
              : unknownNameSentence(`"${specText}" has no export "${imported}".`, imported, [
                  exported,
                ]),
            TS_CODES.IMPORT,
          ),
        );
        const sym = symbols.symbolAt(spec.name);
        if (sym !== undefined) dead.add(sym);
      }
    }
  }
}

export function deadAliasesOf(
  link: LinkProject,
  symbols: LinkSymbols,
  diagnostics: TsCompilerDiagnostic[],
): Set<Symbol> {
  const dead = deadImportBindings(link, symbols);
  refuseUnknownExports(link, symbols, dead, diagnostics);
  refuseImportedHostNames(link, diagnostics);
  return dead;
}
