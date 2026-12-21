import { createFileSystem, createFileSystemLayer } from 'typescript/fs';
import type {
  API,
  ModuleResolutionSpec,
  ModuleResolver,
  Project,
  RawCompilerOptions,
} from 'typescript/sync';
import type { InMemoryFile } from './in-memory-program.js';
import { withSharedApi } from './session.js';

export interface ProjectRequest {
  readonly files: readonly InMemoryFile[];
  readonly rootFiles?: readonly string[];
  readonly compilerOptions: RawCompilerOptions;
  readonly disk: 'unread' | 'read' | { readonly readExcept: readonly string[] };
  readonly resolutions?: ModuleResolutionSpec;
}

export interface Held<Value> {
  use<T>(read: (value: Value, api: API) => T): T;
  close(): void;
}

export type OpenProject = Held<Project>;
export type OpenResolver = Held<ModuleResolver>;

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
  try {
    const snapshot = api.createSnapshot({
      fileSystem: fileSystemOf(request),
      createPrograms: [
        {
          rootFiles: request.rootFiles ?? request.files.map((file) => file.fileName),
          compilerOptions: request.compilerOptions,
          options: resolver === undefined ? undefined : { moduleResolver: resolver },
        },
      ],
    });
    const release = (): void => {
      try {
        snapshot.dispose();
      } finally {
        resolver?.dispose();
      }
    };
    const project = snapshot.getProject(snapshot.operation.createdPrograms[0].id);
    if (project === undefined) {
      release();
      throw new Error('The snapshot holds no project for its program.');
    }
    return { project, release };
  } catch (error) {
    resolver?.dispose();
    throw error;
  }
}

function held<Value>(api: API, value: Value, release: () => void): Held<Value> {
  let closed = false;
  return {
    use: (read) =>
      withSharedApi((current) => {
        if (current !== api) throw new Error(ABANDONED);
        return read(value, current);
      }),
    close() {
      if (closed) return;
      closed = true;
      withSharedApi((current) => {
        if (current === api) release();
      });
    },
  };
}

export function withOpenProject<T>(
  request: ProjectRequest,
  use: (project: Project, api: API) => T,
): T {
  return withSharedApi((api) => {
    const { project, release } = createProject(api, request);
    try {
      return use(project, api);
    } finally {
      release();
    }
  });
}

export function openProject(request: ProjectRequest): OpenProject {
  return withSharedApi((api) => {
    const { project, release } = createProject(api, request);
    return held(api, project, release);
  });
}

export function withResolver<T>(
  compilerOptions: RawCompilerOptions,
  use: (resolver: ModuleResolver, api: API) => T,
): T {
  return withSharedApi((api) => {
    const resolver = api.createModuleResolver(compilerOptions);
    try {
      return use(resolver, api);
    } finally {
      resolver.dispose();
    }
  });
}

export function openResolver(compilerOptions: RawCompilerOptions): OpenResolver {
  return withSharedApi((api) => {
    const resolver = api.createModuleResolver(compilerOptions);
    return held(api, resolver, () => resolver.dispose());
  });
}
