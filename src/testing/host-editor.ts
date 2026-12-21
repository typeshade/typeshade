import { flattenDiagnosticMessage, SymbolFlags } from 'typescript/sync';
import type { JSDocTagInfo } from 'typescript/sync';
import { withOpenProject, type ProjectRequest } from '../compiler/ts/program/open-project.js';
import { LanguageSession } from '../language-service/session/language-session.js';
import { ProgramView } from '../language-service/session/program-view.js';
import { quickInfoAt } from '../language-service/quick-info/quick-info.js';
import type { TscDiagnostic } from './tsc-diagnostics.js';

export interface HostQuickInfo {
  readonly display: string;
  readonly documentation: string;
  readonly tags: readonly JSDocTagInfo[];
}

export interface HostEditor {
  diagnosticsOf(fileName: string): TscDiagnostic[];
  quickInfoAt(fileName: string, offset: number): HostQuickInfo | undefined;
}

export function withHostEditor<T>(request: ProjectRequest, use: (editor: HostEditor) => T): T {
  return withOpenProject(request, (project, api) => {
    const session = new LanguageSession({});
    const view = new ProgramView(api, project, session.plan(), session.paths, undefined);
    const { program, checker } = project;
    return use({
      diagnosticsOf: (fileName) =>
        [
          ...program.getSyntacticDiagnostics(fileName),
          ...program.getSemanticDiagnostics(fileName),
        ].map((d) => ({
          code: d.code,
          fileName: d.fileName,
          line: d.startPosition === undefined ? undefined : d.startPosition.line + 1,
          message: flattenDiagnosticMessage(d, ' '),
        })),
      quickInfoAt: (fileName, offset) => {
        const sourceFile = program.getSourceFile(fileName);
        if (sourceFile === undefined) return undefined;
        const info = quickInfoAt(view, sourceFile, offset);
        if (info === undefined) return undefined;
        const { located } = info;
        const declared =
          located !== undefined && located.flags & SymbolFlags.Alias
            ? checker.getAliasedSymbol(located)
            : located;
        return {
          display: info.display,
          documentation: info.documentation,
          tags: declared === undefined ? [] : checker.getJsDocTagsOfSymbol(declared),
        };
      },
    });
  });
}
