import { createFileSystem } from 'typescript/fs';
import type { Project, RawCompilerOptions } from 'typescript/sync';
import { sharedApi } from './session.js';

export interface InMemoryFile {
  readonly fileName: string;
  readonly text: string;
}

export const ISOLATED_OPTIONS: RawCompilerOptions = { noLib: true, noResolve: true, types: [] };

export function withInMemoryProject<T>(
  files: readonly InMemoryFile[],
  compilerOptions: RawCompilerOptions,
  use: (project: Project) => T,
): T {
  const snapshot = sharedApi().createSnapshot({
    fileSystem: createFileSystem(files.map((file) => [file.fileName, file.text] as const)),
    createPrograms: [{ rootFiles: files.map((file) => file.fileName), compilerOptions }],
  });
  try {
    const project = snapshot.getProject(snapshot.operation.createdPrograms[0].id);
    if (project === undefined) throw new Error('The snapshot holds no project for its program.');
    return use(project);
  } finally {
    snapshot.dispose();
  }
}
