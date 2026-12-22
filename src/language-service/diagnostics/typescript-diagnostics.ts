import type { SourceFile } from 'typescript/ast';
import { flattenDiagnosticMessage } from 'typescript/sync';
import type { Diagnostic } from 'typescript/sync';
import { clampSpan, rangeForSpan } from '../positions.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { severityOfTs } from './severity.js';
import { isFiltered } from './ts-filters.js';
import type { DiagnosticFilterContext } from './types.js';

function toTypeshadeDiagnostic(
  uri: string,
  text: string,
  diagnostic: Diagnostic,
): TypeshadeDiagnostic {
  const span = clampSpan(text, diagnostic.pos, diagnostic.end - diagnostic.pos);
  return {
    uri,
    span,
    range: rangeForSpan(text, span),
    severity: severityOfTs(diagnostic.category),
    message: flattenDiagnosticMessage(diagnostic, '\n'),
    code: diagnostic.code,
    source: 'typescript',
  };
}

export function typeScriptDiagnosticsFrom(
  raw: readonly Diagnostic[],
  context: DiagnosticFilterContext,
  uri: string,
): TypeshadeDiagnostic[] {
  return raw
    .filter((d) => !isFiltered(context, d))
    .map((d) => toTypeshadeDiagnostic(uri, context.sourceFile.text, d));
}

export function getTypeScriptDiagnostics(
  view: ProgramView,
  uri: string,
  sourceFile: SourceFile,
): TypeshadeDiagnostic[] {
  const path = view.paths.programPathOf(uri);
  const [syntactic, semantic] = view.api.batch(
    view.program.getSyntacticDiagnostics.gen(path),
    view.program.getSemanticDiagnostics.gen(path),
  );
  return typeScriptDiagnosticsFrom(
    [...syntactic, ...semantic],
    { sourceFile, checker: view.checker },
    uri,
  );
}
