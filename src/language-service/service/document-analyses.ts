import type { SourceFile } from 'typescript/ast';
import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { ProjectedAnnotations } from '../../compiler/ts/source-file/program-types.js';
import { lastRunOf } from '../../compiler/ts/source-file/begin-run.js';
import type { LanguageSession } from '../session/language-session.js';
import type { ProgramPlan } from '../session/program-plan.js';
import type { TypeshadeDiagnostic } from '../types.js';
import type { AnalyzeSourceFile } from './types.js';

const heldBy = (entry: DocumentAnalysisEntry): boolean => {
  const last = lastRunOf(entry.tree);
  return last === undefined || last === entry.analysis;
};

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

  entryOf(name: string): DocumentAnalysisEntry | undefined {
    const uri = normalizeSourcePath(name);
    const plan = this.session.plan();
    const text = plan.programTextOf(uri);
    if (text === undefined) return undefined;
    const key = this.dependencyKeyOf(uri, plan);
    const cached = this.entries.get(uri);
    if (cached?.key === key && heldBy(cached)) return cached;
    const analyzed = this.analyze(text, uri, plan.insertionsOf(uri), this.session.importHooks());
    const entry = { key, analysis: analyzed.result, tree: analyzed.sourceFile };
    this.entries.set(uri, entry);
    return entry;
  }

  trialOf(
    uri: string,
    text: string,
    projected: ProjectedAnnotations | undefined,
  ): CompileTsSourceResult {
    return this.analyze(text, uri, projected, this.session.importHooks()).result;
  }

  forgetClosed(): void {
    for (const uri of this.entries.keys()) {
      if (!this.session.workspace.isOpen(uri)) this.entries.delete(uri);
    }
  }
}
