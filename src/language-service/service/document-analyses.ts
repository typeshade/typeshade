import type { SourceFile } from 'typescript/ast';
import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { LanguageSession } from '../session/language-session.js';
import type { ProgramPlan } from '../session/program-plan.js';
import type { TypeshadeDiagnostic } from '../types.js';
import type { AnalyzeSourceFile } from './types.js';

export interface DocumentAnalysisEntry {
  readonly key: string;
  readonly analysis: CompileTsSourceResult;
  readonly tree: SourceFile;
  diagnostics?: readonly TypeshadeDiagnostic[];
}

export class DocumentAnalyses {
  private readonly entries = new Map<string, DocumentAnalysisEntry>();

  constructor(
    private readonly session: LanguageSession,
    private readonly analyze: AnalyzeSourceFile,
  ) {}

  dependencyKeyOf(uri: string, plan: ProgramPlan): string {
    return plan.closure
      .dependenciesOf(uri)
      .map((dependency) => `${dependency}@${this.session.workspace.versionKeyOf(dependency)}`)
      .join('|');
  }

  entryOf(uri: string): DocumentAnalysisEntry | undefined {
    const plan = this.session.plan();
    const text = plan.programTextOf(uri);
    if (text === undefined || !this.session.workspace.isOpen(uri)) return undefined;
    const key = this.dependencyKeyOf(uri, plan);
    const cached = this.entries.get(uri);
    if (cached?.key === key) return cached;
    const projection = plan.projectionOf(uri);
    const analyzed = this.analyze(
      text,
      normalizeSourcePath(uri),
      projection === undefined
        ? undefined
        : { starts: projection.insertionStarts(), lengths: projection.insertionLengths() },
      this.session.importHooks(),
    );
    const entry = { key, analysis: analyzed.result, tree: analyzed.sourceFile };
    this.entries.set(uri, entry);
    return entry;
  }

  forget(uri: string): void {
    this.entries.delete(uri);
  }

  forgetClosed(): void {
    for (const uri of this.entries.keys()) {
      if (!this.session.workspace.isOpen(uri)) this.entries.delete(uri);
    }
  }
}
