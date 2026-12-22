import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import type { LanguageSession } from '../session/language-session.js';
import type { HoverProgram, HoverPrograms } from '../hover/types.js';
import type { DocumentAnalyses } from './document-analyses.js';

export function linkingPrograms(
  session: LanguageSession,
  analyses: DocumentAnalyses,
  name: string,
  declaringName: string,
): HoverProgram[] {
  const uri = normalizeSourcePath(name);
  const declaringUri = normalizeSourcePath(declaringName);
  const plan = session.plan();
  const programs: HoverProgram[] = [];
  for (const open of session.workspace.store.uris()) {
    if (open === uri || !plan.closure.dependenciesOf(open).includes(declaringUri)) continue;
    const entry = analyses.entryOf(open);
    if (entry !== undefined)
      programs.push({ uri: open, analysis: entry.analysis, tree: entry.tree });
  }
  return programs;
}

export function programOf(
  session: LanguageSession,
  analyses: DocumentAnalyses,
  name: string,
): HoverProgram | undefined {
  if (!session.workspace.isOpen(name)) return undefined;
  const entry = analyses.entryOf(name);
  return entry === undefined
    ? undefined
    : { uri: normalizeSourcePath(name), analysis: entry.analysis, tree: entry.tree };
}

export function hoverProgramsOf(
  session: LanguageSession,
  analyses: DocumentAnalyses,
  uri: string,
): HoverPrograms {
  return {
    linking: (declaringUri) => linkingPrograms(session, analyses, uri, declaringUri),
    of: (other) => programOf(session, analyses, other),
  };
}
