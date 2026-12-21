import type { LanguageSession } from '../session/language-session.js';
import type { HoverProgram, HoverPrograms } from '../hover/types.js';
import type { DocumentAnalyses } from './document-analyses.js';

export function linkingPrograms(
  session: LanguageSession,
  analyses: DocumentAnalyses,
  uri: string,
  declaringUri: string,
): HoverProgram[] {
  const plan = session.plan();
  const programs: HoverProgram[] = [];
  for (const open of session.workspace.store.uris()) {
    if (open === uri || !plan.closure.dependenciesOf(open).includes(declaringUri)) continue;
    const entry = analyses.entryOf(open);
    if (entry !== undefined) programs.push({ uri: open, analysis: entry.analysis, tree: entry.tree });
  }
  return programs;
}

export function programOf(
  analyses: DocumentAnalyses,
  uri: string,
): HoverProgram | undefined {
  const entry = analyses.entryOf(uri);
  return entry === undefined ? undefined : { uri, analysis: entry.analysis, tree: entry.tree };
}

export function hoverProgramsOf(
  session: LanguageSession,
  analyses: DocumentAnalyses,
  uri: string,
): HoverPrograms {
  return {
    linking: (declaringUri) => linkingPrograms(session, analyses, uri, declaringUri),
    of: (other) => programOf(analyses, other),
  };
}
