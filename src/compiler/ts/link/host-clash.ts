// Implements: Rule 6.12

import { isImportDeclaration, isNamespaceImport } from 'typescript/ast/is';
import type { Identifier, Statement } from 'typescript/ast';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { alsoDeclares } from '../host-functions/refusals.js';
import { isHostDeclaration } from '../host-functions/declaration.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { LinkProject } from './link-project.js';
import type { ProgramFile } from './types.js';
import { declaredNames, fixedNameOf } from './statements.js';

function importBindings(statement: Statement): readonly Identifier[] {
  if (!isImportDeclaration(statement)) return [];
  const clause = statement.importClause;
  if (clause === undefined) return [];
  const bound = clause.name === undefined ? [] : [clause.name];
  const named = clause.namedBindings;
  if (named === undefined) return bound;
  if (isNamespaceImport(named)) return [...bound, named.name];
  return [...bound, ...named.elements.map((e) => e.name)];
}

export function refuseImportedHostNames(
  link: LinkProject,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const f of link.files) {
    const imported = new Set(f.sf.statements.flatMap(importBindings).map((id) => id.text));
    for (const statement of f.sf.statements) {
      if (!isHostDeclaration(statement) && fixedNameOf(statement) !== 'host global') continue;
      for (const id of declaredNames(statement))
        if (imported.has(id.text))
          diagnostics.push(
            diagnosticInFile(f, id, alsoDeclares(id.text), TS_CODES.DUPLICATE_SYMBOL),
          );
    }
  }
}

export const hostNamesOf = (files: readonly ProgramFile[]): readonly string[] =>
  files
    .flatMap((f) => [...f.sf.statements])
    .filter((s) => isHostDeclaration(s) || fixedNameOf(s) === 'host global')
    .flatMap(declaredNames)
    .map((id) => id.text);
