// Implements: Rule 6.12

import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { alsoDeclares } from '../host-functions/refusals.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { LinkProject } from './link-project.js';
import type { ProgramFile } from './types.js';
import { declaredNames, importBindings, isHostName } from './statements.js';

export function refuseImportedHostNames(
  link: LinkProject,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const f of link.files) {
    const imported = new Set(f.sf.statements.flatMap(importBindings).map((id) => id.text));
    for (const statement of f.sf.statements) {
      for (const id of declaredNames(statement))
        if (imported.has(id.text) && isHostName(statement, id))
          diagnostics.push(
            diagnosticInFile(f, id, alsoDeclares(id.text), TS_CODES.DUPLICATE_SYMBOL),
          );
    }
  }
}

export const hostNamesOf = (files: readonly ProgramFile[]): readonly string[] =>
  files
    .flatMap((f) => [...f.sf.statements])
    .flatMap((s) => declaredNames(s).filter((id) => isHostName(s, id)))
    .map((id) => id.text);
