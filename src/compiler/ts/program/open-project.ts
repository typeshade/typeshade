import { createFileSystem, createFileSystemLayer } from 'typescript/fs';
import type {
  API,
  ModuleResolutionSpec,
  ModuleResolver,
  Project,
  RawCompilerOptions,
  Snapshot,
} from 'typescript/sync';
import type { InMemoryFile } from './in-memory-program.js';
import { isSharedApi, openOnSharedApi, withSharedApi } from './session.js';

export interface ProjectRequest {
  readonly files: readonly InMemoryFile[];
  readonly rootFiles?: readonly string[];
  readonly compilerOptions: RawCompilerOptions;
  readonly disk: 'unread' | 'read' | { readonly readExcept: readonly string[] };
  readonly resolutions?: ModuleResolutionSpec | undefined;
}

export interface Held<Value> {
  use<T>(read: (value: Value, api: API) => T): T;
  close(): void;
}

export type OpenProject = Held<Project>;
export type OpenResolver = Held<ModuleResolver>;

const CLOSED = 'This object is closed.';
const ABANDONED = 'The API that held this object was abandoned; open it again.';

function fileSystemOf(request: ProjectRequest) {
  const entries = request.files.map((file) => [file.fileName, file.text] as const);
  if (request.disk === 'unread') return createFileSystem(entries);
  if (request.disk === 'read') return createFileSystemLayer(entries);
  return createFileSystemLayer(entries, { removedPaths: request.disk.readExcept });
}

function createProject(
  api: API,
  request: ProjectRequest,
): { project: Project; release: () => void } {
  const resolver =
    request.resolutions === undefined
      ? undefined
      : api.createModuleResolver(request.compilerOptions, {
          moduleResolutions: request.resolutions,
        });
  let snapshot: Snapshot;
  try {
    snapshot = api.createSnapshot({
      fileSystem: fileSystemOf(request),
      createPrograms: [
        {
          rootFiles: request.rootFiles ?? request.files.map((file) => file.fileName),
          compilerOptions: request.compilerOptions,
          options: resolver === undefined ? undefined : { moduleResolver: resolver },
        },
      ],
    });
  } catch (error) {
    attempt(() => resolver?.dispose());
    throw error;
  }
  const release = (): void => {
    try {
      snapshot.dispose();
    } finally {
      resolver?.dispose();
    }
  };
  try {
    const created = snapshot.operation.createdPrograms?.[0];
    const project = created === undefined ? undefined : snapshot.getProject(created.id);
    if (project === undefined) throw new Error('The snapshot holds no project for its program.');
    return { project, release };
  } catch (error) {
    attempt(release);
    throw error;
  }
}

function releaseWhileShared(api: API, release: () => void): void {
  if (isSharedApi(api)) release();
}

function readOnApi<Value, T>(api: API, value: Value, read: (value: Value, api: API) => T): T {
  return withSharedApi((current) => {
    if (current !== api) throw new Error(ABANDONED);
    return read(value, current);
  });
}

function held<Value>(api: API, value: Value, release: () => void): Held<Value> {
  let closed = false;
  return {
    use: (read) => {
      if (closed) throw new Error(CLOSED);
      return readOnApi(api, value, read);
    },
    close() {
      if (closed) return;
      closed = true;
      releaseWhileShared(api, release);
    },
  };
}

function scoped<T>(api: API, release: () => void, use: () => T): T {
  let result: T;
  try {
    result = use();
  } catch (error) {
    attempt(() => releaseWhileShared(api, release));
    throw error;
  }
  releaseWhileShared(api, release);
  return result;
}

function attempt(action: () => void): void {
  try {
    action();
  } catch {
    return;
  }
}

function openedProject(request: ProjectRequest) {
  return openOnSharedApi((api) => ({ api, ...createProject(api, request) }));
}

function openedResolver(compilerOptions: RawCompilerOptions) {
  return openOnSharedApi((api) => ({ api, resolver: api.createModuleResolver(compilerOptions) }));
}

export function withOpenProject<T>(
  request: ProjectRequest,
  use: (project: Project, api: API) => T,
): T {
  const { api, project, release } = openedProject(request);
  return scoped(api, release, () => readOnApi(api, project, use));
}

export function openProject(request: ProjectRequest): OpenProject {
  const { api, project, release } = openedProject(request);
  return held(api, project, release);
}

export function withResolver<T>(
  compilerOptions: RawCompilerOptions,
  use: (resolver: ModuleResolver, api: API) => T,
): T {
  const { api, resolver } = openedResolver(compilerOptions);
  return scoped(
    api,
    () => resolver.dispose(),
    () => readOnApi(api, resolver, use),
  );
}

export function openResolver(compilerOptions: RawCompilerOptions): OpenResolver {
  const { api, resolver } = openedResolver(compilerOptions);
  return held(api, resolver, () => resolver.dispose());
}
