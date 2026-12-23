import type { Project, RawCompilerOptions } from 'typescript/sync';
import { withInMemoryProject } from '../compiler/ts/program/in-memory-program.js';
import { LanguageSession } from '../language-service/session/language-session.js';
import type { ProgramView } from '../language-service/session/program-view.js';
import { request } from '../language-service/session/request.js';
import { SHADE_DTS } from '../language-service/ambient.js';

export function inAmbientProgram<T>(
  source: string,
  uri: string,
  use: (view: ProgramView) => T,
  ambientLib: string = SHADE_DTS,
): T {
  const session = new LanguageSession({ ambientLib });
  session.openDocument(uri, source, undefined);
  try {
    return request(session, use);
  } finally {
    session.closeDocument(uri);
  }
}

export function withBareLibrary<T>(
  fileName: string,
  text: string,
  options: RawCompilerOptions,
  use: (project: Project) => T,
): T {
  return withInMemoryProject(
    [{ fileName, text }],
    { ...options, noLib: true, types: [], noEmit: true },
    use,
  );
}

export function preEmitDiagnosticTexts(project: Project, fileName: string): string[] {
  const { program } = project;
  return [
    ...program.getSyntacticDiagnostics(fileName),
    ...program.getSemanticDiagnostics(fileName),
    ...program.getGlobalDiagnostics(),
    ...program.getProgramDiagnostics(),
  ].map((d) => d.text);
}
