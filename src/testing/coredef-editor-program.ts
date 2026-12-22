import type { Node, SourceFile } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import { documentDiagnostics } from '../language-service/diagnostics/document-diagnostics.js';
import { analyzeSourceFile } from '../language-service/service.js';
import { DocumentAnalyses } from '../language-service/service/document-analyses.js';
import { LanguageSession } from '../language-service/session/language-session.js';
import type { ProgramView } from '../language-service/session/program-view.js';
import { request } from '../language-service/session/request.js';

export function callBetween(sourceFile: SourceFile, from: number, to: number): Node | undefined {
  let found: Node | undefined;
  const visit = (n: Node): void => {
    if (n.getStart(sourceFile) > from || n.getEnd() < to) return;
    if (isCallExpression(n) && n.getStart(sourceFile) === from && n.getEnd() === to) found = n;
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

export interface EditorError {
  readonly at: number;
  readonly text: string;
}

export function inOneProgram<T>(
  ambientLib: string,
  uri: string,
  source: string,
  use: (view: ProgramView, errors: readonly EditorError[]) => T,
): T {
  const session = new LanguageSession({ ambientLib });
  session.openDocument(uri, source, undefined);
  try {
    return request(session, (view) => {
      const projection = view.plan.projectionOf(uri);
      const errors = documentDiagnostics(
        view,
        session,
        new DocumentAnalyses(session, analyzeSourceFile),
        uri,
        false,
      )
        .filter((d) => d.source === 'typescript' && d.severity === 'error')
        .map((d) => ({
          at: projection?.toOriginal(d.span.start) ?? d.span.start,
          text: `TS${String(d.code)} ${d.message}`,
        }));
      return use(view, errors);
    });
  } finally {
    session.closeDocument(uri);
  }
}
