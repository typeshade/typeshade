import type { SourceFile } from 'typescript/ast';
import type { Diagnostic, Project } from 'typescript/sync';
import { ISOLATED_OPTIONS } from './in-memory-program.js';
import { withOpenProject } from './open-project.js';
import { programNameOf } from './program-name.js';

export interface ParsedSource {
  readonly hostName: string;
  readonly sourceFile: SourceFile;
  readonly syntaxErrors: readonly Diagnostic[];
}

export interface SourceUnit extends ParsedSource {
  readonly programName: string;
  readonly project: Project;
}

export function withSourceUnit<T>(hostName: string, text: string, use: (unit: SourceUnit) => T): T {
  const programName = programNameOf(hostName);
  return withOpenProject(
    { files: [{ fileName: programName, text }], compilerOptions: ISOLATED_OPTIONS, disk: 'unread' },
    (project) => {
      const sourceFile = project.program.getSourceFile(programName);
      if (sourceFile === undefined) throw new Error(`The program holds no file ${programName}.`);
      const syntaxErrors = project.program.getSyntacticDiagnostics([programName]);
      return use({ hostName, programName, sourceFile, syntaxErrors, project });
    },
  );
}
