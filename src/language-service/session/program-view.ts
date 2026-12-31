import type { SourceFile } from 'typescript/ast';
import type { API, Checker, LanguageService, Program, Project } from 'typescript/sync';
import type { ProgramPaths } from './program-paths.js';
import type { ProgramPlan } from './program-plan.js';

interface EditedProgram {
  edited<T>(path: string, text: string, use: (project: Project) => T): T;
}

export class ProgramView {
  private readonly sourceFiles = new Map<string, SourceFile | undefined>();

  constructor(
    readonly api: API,
    readonly project: Project,
    readonly plan: ProgramPlan,
    readonly paths: ProgramPaths,
    readonly ambientLibUri: string | undefined,
    private readonly snapshot?: EditedProgram,
  ) {}

  get program(): Program {
    return this.project.program;
  }

  get checker(): Checker {
    return this.project.checker;
  }

  get languageService(): LanguageService {
    return this.project.languageService;
  }

  edited<T>(uri: string, text: string, use: (view: ProgramView) => T): T {
    return this.snapshot!.edited(this.paths.programPathOf(uri), text, (project) =>
      use(
        new ProgramView(
          this.api,
          project,
          this.plan,
          this.paths,
          this.ambientLibUri,
          this.snapshot,
        ),
      ),
    );
  }

  sourceFile(uri: string): SourceFile | undefined {
    if (!this.sourceFiles.has(uri)) {
      this.sourceFiles.set(uri, this.program.getSourceFile(this.paths.programPathOf(uri)));
    }
    return this.sourceFiles.get(uri);
  }
}
