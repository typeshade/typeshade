import { flattenDiagnosticMessage } from 'typescript/sync';
import type { API, Project, RawCompilerOptions } from 'typescript/sync';
import type { InMemoryFile } from './in-memory-program.js';
import {
  openProject,
  withOpenProject,
  type OpenProject,
  type ProjectRequest,
} from './open-project.js';
import { openOnSharedApi } from './session.js';

export interface ConfiguredExtras {
  readonly files?: readonly InMemoryFile[];
  readonly rootFiles?: readonly string[];
  readonly compilerOptions?: RawCompilerOptions;
}

function requestOf(configFile: string, extras: ConfiguredExtras): ProjectRequest {
  const parsed = openOnSharedApi((api) => api.parseConfigFile(configFile));
  if (parsed.errors.length > 0) {
    const reasons = parsed.errors.map((error) => flattenDiagnosticMessage(error, ' '));
    throw new Error(`${configFile}: ${reasons.join('; ')}`);
  }
  const files = extras.files ?? [];
  return {
    files,
    rootFiles: extras.rootFiles ?? [...parsed.fileNames, ...files.map((file) => file.fileName)],
    compilerOptions: { ...parsed.options, ...extras.compilerOptions },
    disk: 'read',
  };
}

export function openConfiguredProject(
  configFile: string,
  extras: ConfiguredExtras = {},
): OpenProject {
  return openProject(requestOf(configFile, extras));
}

export function withConfiguredProject<T>(
  configFile: string,
  use: (project: Project, api: API) => T,
  extras: ConfiguredExtras = {},
): T {
  return withOpenProject(requestOf(configFile, extras), use);
}
