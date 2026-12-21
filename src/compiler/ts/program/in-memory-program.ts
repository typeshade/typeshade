import { createFileSystem } from 'typescript/fs';
import type { Program, RawCompilerOptions } from 'typescript/sync';
import { sharedApi } from './session.js';

export interface InMemoryFile {
  readonly fileName: string;
  readonly text: string;
}

export const ISOLATED_OPTIONS: RawCompilerOptions = { noLib: true, noResolve: true, types: [] };

export function withInMemoryProgram<T>(
  files: readonly InMemoryFile[],
  compilerOptions: RawCompilerOptions,
  use: (program: Program) => T,
): T {
  const snapshot = sharedApi().createSnapshot({
    fileSystem: createFileSystem(files.map((file) => [file.fileName, file.text] as const)),
    createPrograms: [{ rootFiles: files.map((file) => file.fileName), compilerOptions }],
  });
  try {
    return use(snapshot.operation.createdPrograms[0]);
  } finally {
    snapshot.dispose();
  }
}
