import { TS_CODES } from '../../compiler/ts/codes.js';
import { isAbstractDivisionRefusal } from '../../compiler/ts/abstract-const.js';
import { relatedSitesOf } from '../../compiler/ts/diagnostic.js';
import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import {
  getTypeScriptDiagnostics,
  getTypeshadeDiagnostics,
  mergeDiagnostics,
} from '../diagnostics.js';
import type { DocumentAnalyses } from '../service/document-analyses.js';
import { byDocumentOrder } from '../service/document-order.js';
import { linkingPrograms } from '../service/linking-programs.js';
import type { LanguageSession } from '../session/language-session.js';
import type { ProgramView } from '../session/program-view.js';
import { withoutFalseArithmeticReports } from '../type-parameter-trial/without-false-reports.js';
import type { TypeshadeDiagnostic, TypeshadePosition } from '../types.js';

const before = (a: TypeshadePosition, b: TypeshadePosition): boolean =>
  a.line < b.line || (a.line === b.line && a.character <= b.character);

function abstractDivisionSites(
  session: LanguageSession,
  analyses: DocumentAnalyses,
  uri: string,
): { start: TypeshadePosition; end: TypeshadePosition }[] {
  const fileName = normalizeSourcePath(uri);
  const sites: { start: TypeshadePosition; end: TypeshadePosition }[] = [];
  for (const program of linkingPrograms(session, analyses, uri, uri)) {
    for (const d of program.analysis.diagnostics) {
      if (!isAbstractDivisionRefusal(d)) continue;
      for (const site of relatedSitesOf(d)) {
        if (site.fileName !== fileName) continue;
        sites.push({
          start: { line: site.line - 1, character: site.character - 1 },
          end: { line: site.endLine - 1, character: site.endCharacter - 1 },
        });
      }
    }
  }
  return sites;
}

export function documentDiagnostics(
  view: ProgramView,
  session: LanguageSession,
  analyses: DocumentAnalyses,
  uri: string,
  merge: boolean,
): readonly TypeshadeDiagnostic[] {
  const sourceFile = view.sourceFile(uri);
  const entry = analyses.entryOf(uri);
  if (sourceFile === undefined || entry === undefined) return [];
  const fileName = normalizeSourcePath(uri);
  entry.diagnostics ??= mergeDiagnostics(
    sourceFile,
    withoutFalseArithmeticReports(getTypeScriptDiagnostics(view, uri, sourceFile), view.checker, {
      sourceFile,
      fileName,
      analysis: entry.analysis,
      projected: view.plan.insertionsOf(fileName),
      analyse: (text, projected) => analyses.trialOf(fileName, text, projected),
    }),
    getTypeshadeDiagnostics(entry.analysis, sourceFile.text, fileName, uri),
    merge ? { result: entry.analysis, tree: entry.tree, fileName } : undefined,
    view.checker,
  ).sort(byDocumentOrder);
  const sites = abstractDivisionSites(session, analyses, uri);
  if (sites.length === 0) return entry.diagnostics;
  return entry.diagnostics.filter(
    (o) =>
      !(
        o.code === TS_CODES.TYPE_MISMATCH &&
        o.severity === 'error' &&
        !isAbstractDivisionRefusal({ code: String(o.code), message: o.message }) &&
        sites.some((site) => before(o.range.start, site.start) && before(site.end, o.range.end))
      ),
  );
}
