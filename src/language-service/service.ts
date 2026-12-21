import { compileTsProgram } from '../compiler/ts/source-file.js';
import { normalizeSourcePath } from '../compiler/ts/specifier.js';
import { getCompiledOutput } from './compiled-output/compiled-output.js';
import { getCompletions } from './completions/typescript-completions.js';
import { getDefinition } from './definition/definition.js';
import { documentDiagnostics } from './diagnostics/document-diagnostics.js';
import { getHover } from './hover/hover-at.js';
import { getDocumentSymbols } from './navigation/document-symbols.js';
import { offsetAt, positionAt } from './positions.js';
import { getReferences } from './references/references.js';
import { prepareRename, rename } from './rename/rename.js';
import { getSemanticTokens } from './semantic-tokens/semantic-tokens.js';
import { DocumentAnalyses } from './service/document-analyses.js';
import { notInitializedDiagnostic } from './service/not-initialized.js';
import { unlessNotInitialized } from '../compiler/ts/program/not-initialized.js';

import { readers } from './service/import-hooks.js';
import { hoverProgramsOf } from './service/linking-programs.js';
import { projected } from './service/projected.js';
import type {
  AnalyzeSourceFile,
  TypeshadeLanguageService,
  TypeshadeLanguageServiceHost,
  TypeshadeLanguageServiceTestOptions,
} from './service/types.js';
import { LanguageSession } from './session/language-session.js';
import { AMBIENT_LIB_URI } from './session/program-paths.js';
import type { ProgramView } from './session/program-view.js';
import { request } from './session/request.js';
import { getSignatureHelp } from './signature-help/signature-help.js';
import type { TypeshadePosition } from './types.js';

export { importHooksOf } from './service/import-hooks.js';
export type {
  TypeshadeLanguageService,
  TypeshadeLanguageServiceHost,
  AnalyzeSourceFile,
  TypeshadeLanguageServiceTestOptions,
} from './service/types.js';
export { AMBIENT_LIB_URI } from './session/program-paths.js';

export const analyzeSourceFile: AnalyzeSourceFile = (text, fileName, projection, imports) =>
  compileTsProgram(text, {
    fileName,
    requireDirective: true,
    emit: false,
    projection,
    ...imports,
  });

/**
 * Creates a Typeshade language service (design doc §4). `host` configures the ambient lib and
 * multi-file import resolution (`TypeshadeLanguageServiceHost`, defined in `service/types.ts`); omit it
 * for the bundled ambient lib and same-directory relative-import resolution.
 */
export function createTypeshadeLanguageService(
  host: TypeshadeLanguageServiceHost = {},
): TypeshadeLanguageService {
  return createTypeshadeLanguageServiceWith(host, analyzeSourceFile);
}

export function createTypeshadeLanguageServiceWith(
  host: TypeshadeLanguageServiceHost,
  analyze: AnalyzeSourceFile,
  options: TypeshadeLanguageServiceTestOptions = {},
): TypeshadeLanguageService {
  const session = new LanguageSession(host);
  const analyses = new DocumentAnalyses(session, analyze);
  const merge = options.merge !== false;
  const { workspace } = session;

  const run = <T>(use: (view: ProgramView) => T, absent: T): T =>
    request(session, use, () => absent);
  const atPosition = <T>(
    uri: string,
    position: TypeshadePosition,
    absent: T,
    use: (view: ProgramView, offset: number) => T,
  ): T =>
    run((view) => {
      const sourceFile = view.sourceFile(uri);
      return sourceFile === undefined ? absent : use(view, offsetAt(sourceFile.text, position));
    }, absent);
  const textOf = (uri: string): string | undefined => {
    const known = normalizeSourcePath(uri);
    const programUri = known === workspace.ambientLibUri ? AMBIENT_LIB_URI : known;
    return unlessNotInitialized(
      () => session.plan().programTextOf(programUri),
      () => undefined,
    );
  };

  const inner: TypeshadeLanguageService = {
    openDocument(uri, text, version) {
      session.openDocument(uri, text, version);
    },
    updateDocument(uri, text, version) {
      session.openDocument(uri, text, version);
    },
    closeDocument(uri) {
      session.closeDocument(uri);
      analyses.forgetClosed();
    },
    getDiagnostics: (uri) =>
      workspace.isOpen(uri)
        ? request(
            session,
            (view) => documentDiagnostics(view, session, analyses, uri, merge),
            (error) => [notInitializedDiagnostic(uri, error)],
          )
        : [],
    getCompletions: (uri, position) =>
      atPosition(uri, position, [], (view, offset) => getCompletions(view, uri, offset)),
    getHover: (uri, position) =>
      atPosition(uri, position, undefined, (view, offset) => {
        const entry = analyses.entryOf(uri);
        return entry === undefined
          ? undefined
          : getHover(
              view,
              uri,
              offset,
              { result: entry.analysis, tree: entry.tree, fileName: normalizeSourcePath(uri) },
              hoverProgramsOf(session, analyses, uri),
            );
      }),
    getDefinition: (uri, position) =>
      atPosition(uri, position, [], (view, offset) => getDefinition(view, uri, offset)),
    getReferences: (uri, position, referenceOptions) =>
      atPosition(uri, position, [], (view, offset) =>
        getReferences(view, uri, offset, referenceOptions),
      ),
    getDocumentSymbols: (uri) =>
      run((view) => {
        const entry = analyses.entryOf(uri);
        return entry === undefined ? [] : getDocumentSymbols(view, uri, entry.analysis);
      }, []),
    getSignatureHelp: (uri, position) =>
      atPosition(uri, position, undefined, (view, offset) =>
        getSignatureHelp(view, uri, offset, analyses.entryOf(uri)?.analysis),
      ),
    prepareRename: (uri, position) =>
      atPosition(uri, position, undefined, (view, offset) => prepareRename(view, uri, offset)),
    rename: (uri, position, newName) =>
      atPosition(uri, position, {}, (view, offset) => rename(view, uri, offset, newName)),
    getSemanticTokens: (uri, range) =>
      run((view) => {
        const entry = analyses.entryOf(uri);
        return entry === undefined ? [] : getSemanticTokens(view, uri, entry.analysis, range);
      }, []),
    getCompiledOutput: (uri, target) =>
      workspace.isOpen(uri)
        ? run((view) => getCompiledOutput(view, session, analyses, uri, target, merge), undefined)
        : undefined,
    positionAt(uri, offset) {
      const text = textOf(uri);
      return text === undefined ? { line: 0, character: 0 } : positionAt(text, offset);
    },
    offsetAt(uri, position) {
      const text = textOf(uri);
      return text === undefined ? 0 : offsetAt(text, position);
    },
  };
  const service = projected(inner, (uri) =>
    unlessNotInitialized(
      () => session.plan().projectionOf(normalizeSourcePath(uri)),
      () => undefined,
    ),
  );
  readers.set(service, workspace.importHooks);
  return service;
}
