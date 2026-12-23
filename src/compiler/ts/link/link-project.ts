import type { Statement } from 'typescript/ast';
import type { Diagnostic, ModuleResolutionSpec, Project } from 'typescript/sync';
import { withInMemoryProject } from '../program/in-memory-program.js';
import type { Discovery } from './discovery.js';
import { LINK_COMPILER_OPTIONS } from './link-options.js';
import type { PlainTarget, ProgramFile } from './types.js';
import { containingDirectoryOf, virtualFilesOf } from './virtual-files.js';
import type { VirtualFiles } from './virtual-files.js';

export interface LinkProject {
  readonly project: Project;
  readonly files: readonly ProgramFile[];
  readonly virtualFiles: VirtualFiles;
  readonly refused: ReadonlySet<Statement>;
  readonly plain: ReadonlyMap<Statement, PlainTarget>;
  importedBy(from: ProgramFile, specifier: string): ProgramFile | undefined;
}

function resolutionsOf(discovery: Discovery, virtualFiles: VirtualFiles): ModuleResolutionSpec {
  const entries = new Map<string, ModuleResolutionSpec['entries'][number]>();
  for (const { from, specifier, target } of discovery.resolved) {
    const containing = containingDirectoryOf(virtualFiles.programNameOf(from)!);
    entries.set(`${containing}\0${specifier}`, {
      moduleName: specifier,
      containingDirectory: containing,
      result: { resolvedFileName: virtualFiles.programNameOf(target)! },
    });
  }
  return { fallback: 'unresolved', entries: [...entries.values()] };
}

function syntaxErrorsByFile(
  project: Project,
  programNames: readonly string[],
): ReadonlyMap<string, readonly Diagnostic[]> {
  const byFile = new Map<string, Diagnostic[]>(programNames.map((name) => [name, []]));
  for (const diagnostic of project.program.getSyntacticDiagnostics([...programNames])) {
    if (diagnostic.fileName !== undefined) byFile.get(diagnostic.fileName)?.push(diagnostic);
  }
  return byFile;
}

export function withLinkProject<T>(discovery: Discovery, use: (link: LinkProject) => T): T {
  const virtualFiles = virtualFilesOf(discovery.order.map((file) => file.name));
  const sources = discovery.order.map((file, index) => ({
    fileName: virtualFiles.programNames[index]!,
    text: file.sf.text,
  }));
  return withInMemoryProject(
    sources,
    LINK_COMPILER_OPTIONS,
    (project) => {
      const syntaxErrors = syntaxErrorsByFile(project, virtualFiles.programNames);
      const files: ProgramFile[] = discovery.order.map((found, index) => {
        const programName = virtualFiles.programNames[index]!;
        const sf = project.program.getSourceFile(programName);
        if (sf === undefined) throw new Error(`The link program holds no file ${programName}.`);
        return {
          name: found.name,
          programName,
          sf,
          syntaxErrors: syntaxErrors.get(programName) ?? [],
          root: found.root,
          pkg: found.pkg,
          imports: [],
        };
      });
      const byName = new Map(files.map((file) => [file.name, file]));
      discovery.order.forEach((found, index) => {
        files[index]!.imports.push(...found.imports.map((imported) => byName.get(imported.name)!));
      });
      const imported = new Map(
        discovery.resolved.map(({ from, specifier, target }) => [
          `${from}\0${specifier}`,
          byName.get(target)!,
        ]),
      );
      const refused = new Set<Statement>(
        discovery.refused.map(
          ({ file, statement }) =>
            byName.get(file.name)!.sf.statements[file.sf.statements.indexOf(statement)]!,
        ),
      );
      const plain = new Map<Statement, PlainTarget>(
        discovery.plain.map(({ file, statement, specifier, target }) => [
          byName.get(file.name)!.sf.statements[file.sf.statements.indexOf(statement)]!,
          { specifier, target },
        ]),
      );
      return use({
        project,
        plain,
        files,
        virtualFiles,
        refused,
        importedBy: (from, specifier) => imported.get(`${from.name}\0${specifier}`),
      });
    },
    resolutionsOf(discovery, virtualFiles),
  );
}
