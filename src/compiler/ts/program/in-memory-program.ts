import type { API, ModuleResolutionSpec, Project, RawCompilerOptions } from 'typescript/sync';
import { withOpenProject } from './open-project.js';

export interface InMemoryFile {
  readonly fileName: string;
  readonly text: string;
}

export const ISOLATED_OPTIONS: RawCompilerOptions = { noLib: true, noResolve: true, types: [] };

export function withInMemoryProject<T>(
  files: readonly InMemoryFile[],
  compilerOptions: RawCompilerOptions,
  use: (project: Project, api: API) => T,
  resolutions?: ModuleResolutionSpec,
): T {
  return withOpenProject({ files, compilerOptions, disk: 'unread', resolutions }, use);
}
