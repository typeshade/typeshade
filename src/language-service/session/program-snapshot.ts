import { createFileSystemFromSnapshot, createFileSystemLayer } from 'typescript/fs';
import type { API, ModuleResolver, Project, Snapshot, SyntheticProjectId } from 'typescript/sync';
import { releaseOnSharedApi } from '../../compiler/ts/program/session.js';
import type { AmbientBases } from './ambient-base.js';
import { TYPESHADE_COMPILER_OPTIONS } from './compiler-options.js';
import type { ProgramPlan } from './program-plan.js';
import { AMBIENT_PROGRAM_PATH } from './program-paths.js';
import type { Pooled, SnapshotPool } from './snapshot-pool.js';

const PREFERENCES = {
  includeCompletionsForModuleExports: false,
  includeCompletionsForImportStatements: false,
};

interface Built {
  readonly api: API;
  readonly snapshot: Snapshot;
  readonly projectId: SyntheticProjectId;
  readonly resolver: ModuleResolver;
  readonly resolutionsKey: string;
  readonly files: ReadonlyMap<string, string>;
  readonly roots: readonly string[];
  readonly generation: number;
}

export class ProgramSnapshot implements Pooled {
  private built: Built | undefined;

  constructor(
    private readonly pool: SnapshotPool,
    private readonly bases: AmbientBases,
    private readonly ambientLib: string,
  ) {}

  projectOn(api: API, plan: ProgramPlan): Project {
    if (this.built !== undefined && this.built.api !== api) this.drop();
    const before = this.built;
    if (before !== undefined && before.generation === plan.generation) {
      return this.projectOf(before);
    }
    const built = before === undefined ? this.create(api, plan) : this.update(before, plan);
    this.built = built;
    this.pool.touch(api, this);
    return this.projectOf(built);
  }

  edited<T>(path: string, text: string, use: (project: Project) => T): T {
    const { snapshot, projectId, roots, resolver } = this.built!;
    const next = snapshot.update({
      fileSystem: createFileSystemFromSnapshot(snapshot, createFileSystemLayer([[path, text]])),
      fileNotifications: { changed: [path], created: [], deleted: [] },
      reconfigurePrograms: [
        {
          id: projectId,
          rootFiles: roots,
          compilerOptions: TYPESHADE_COMPILER_OPTIONS,
          options: { moduleResolver: resolver },
        },
      ],
    });
    try {
      return use(next.getProject(projectId)!);
    } finally {
      next.dispose();
    }
  }

  dispose(): void {
    const built = this.built;
    this.built = undefined;
    if (built === undefined) return;
    releaseOnSharedApi(built.api, () => {
      try {
        built.snapshot.dispose();
      } finally {
        built.resolver.dispose();
      }
    });
  }

  drop(): void {
    this.built = undefined;
  }

  holding<T>(use: () => T): T {
    return this.pool.holding(this, use);
  }

  release(): void {
    this.pool.forget(this);
    this.dispose();
  }

  retire(): void {
    this.pool.retire(this);
  }

  private projectOf(built: Built): Project {
    const project = built.snapshot.getProject(built.projectId);
    if (project === undefined) throw new Error('The snapshot holds no project for its program.');
    return project;
  }

  private create(api: API, plan: ProgramPlan): Built {
    const base = this.bases.baseOn(api, this.ambientLib);
    const resolver = api.createModuleResolver(TYPESHADE_COMPILER_OPTIONS, {
      moduleResolutions: plan.resolutions,
    });
    try {
      const snapshot = api.createSnapshot({
        userPreferences: PREFERENCES,
        fileSystem: createFileSystemFromSnapshot(
          base,
          createFileSystemLayer(sourcesOf(plan.files)),
        ),
        createPrograms: [
          {
            rootFiles: plan.roots,
            compilerOptions: TYPESHADE_COMPILER_OPTIONS,
            options: { moduleResolver: resolver },
          },
        ],
      });
      const projectId = snapshot.operation.createdPrograms[0].id;
      return built(api, snapshot, projectId, resolver, plan);
    } catch (error) {
      resolver.dispose();
      throw error;
    }
  }

  private update(before: Built, plan: ProgramPlan): Built {
    const created = [...plan.files.keys()].filter((path) => !before.files.has(path));
    const deleted = [...before.files.keys()].filter((path) => !plan.files.has(path));
    const changed = [...plan.files]
      .filter(([path, text]) => before.files.has(path) && before.files.get(path) !== text)
      .map(([path]) => path);
    const unchanged =
      created.length + deleted.length + changed.length === 0 &&
      before.resolutionsKey === plan.resolutionsKey &&
      sameList(before.roots, plan.roots);
    if (unchanged) return { ...before, generation: plan.generation };
    const resolver =
      before.resolutionsKey === plan.resolutionsKey
        ? before.resolver
        : before.api.createModuleResolver(TYPESHADE_COMPILER_OPTIONS, {
            moduleResolutions: plan.resolutions,
          });
    try {
      const snapshot = before.snapshot.update({
        fileSystem: createFileSystemFromSnapshot(
          before.snapshot,
          createFileSystemLayer(
            [...created, ...changed].map((path) => [path, plan.files.get(path)!] as const),
            { removedPaths: deleted },
          ),
        ),
        fileNotifications: { changed, created, deleted },
        reconfigurePrograms: [
          {
            id: before.projectId,
            rootFiles: plan.roots,
            compilerOptions: TYPESHADE_COMPILER_OPTIONS,
            options: { moduleResolver: resolver },
          },
        ],
      });
      const next = built(before.api, snapshot, before.projectId, resolver, plan);
      before.snapshot.dispose();
      if (resolver !== before.resolver) before.resolver.dispose();
      return next;
    } catch (error) {
      if (resolver !== before.resolver) resolver.dispose();
      throw error;
    }
  }
}

function built(
  api: API,
  snapshot: Snapshot,
  projectId: SyntheticProjectId,
  resolver: ModuleResolver,
  plan: ProgramPlan,
): Built {
  return {
    api,
    snapshot,
    projectId,
    resolver,
    resolutionsKey: plan.resolutionsKey,
    files: plan.files,
    roots: plan.roots,
    generation: plan.generation,
  };
}

function sourcesOf(files: ReadonlyMap<string, string>) {
  return [...files].filter(([path]) => path !== AMBIENT_PROGRAM_PATH);
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}
