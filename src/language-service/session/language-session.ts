import type { API } from 'typescript/sync';
import { markProjectedReader } from '../../compiler/ts/abstract-const/projected-readers.js';
import type { ImportHooks } from '../../compiler/ts/link.js';
import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import type { TypeshadeLanguageServiceHost } from '../service/types.js';
import { AmbientBases } from './ambient-base.js';
import { ImportSpecifierCache } from './import-specifier-cache.js';
import { ProgramPaths } from './program-paths.js';
import { PlainReads } from './plain-reads.js';
import { planProgram, type PlanInputs, type ProgramPlan } from './program-plan.js';
import { ProgramSnapshot } from './program-snapshot.js';
import { ProgramView } from './program-view.js';
import { Projections } from './projections.js';
import { SnapshotPool } from './snapshot-pool.js';
import { Workspace } from './workspace.js';

export interface SessionResources {
  readonly pool: SnapshotPool;
  readonly bases: AmbientBases;
}

const LIVE_SNAPSHOT_LIMIT = 4;

export function createSessionResources(limit: number = LIVE_SNAPSHOT_LIMIT): SessionResources {
  const pool = new SnapshotPool(limit);
  return { pool, bases: new AmbientBases(pool) };
}

export const SHARED_SESSION_RESOURCES = createSessionResources();

const abandonedSessions = new FinalizationRegistry<ProgramSnapshot>((snapshot) => {
  snapshot.retire();
});

export class LanguageSession {
  readonly workspace: Workspace;
  readonly paths: ProgramPaths = new ProgramPaths();
  private readonly inputs: PlanInputs;
  private readonly snapshot: ProgramSnapshot;
  private current: ProgramPlan | undefined;
  private view: ProgramView | undefined;
  private hooks: { readonly plan: ProgramPlan; readonly hooks: ImportHooks } | undefined;

  constructor(
    host: TypeshadeLanguageServiceHost,
    resources: SessionResources = SHARED_SESSION_RESOURCES,
  ) {
    this.workspace = new Workspace(host);
    this.inputs = {
      workspace: this.workspace,
      specifiers: new ImportSpecifierCache(),
      plain: new PlainReads(),
      projections: new Projections(this.workspace),
      paths: this.paths,
    };
    this.snapshot = new ProgramSnapshot(resources.pool, resources.bases, this.workspace.ambientLib);
    abandonedSessions.register(this, this.snapshot);
  }

  openDocument(uri: string, text: string, version: number | undefined): void {
    this.workspace.store.store(uri, text, version);
  }

  closeDocument(uri: string): void {
    this.workspace.store.close(uri);
    this.inputs.projections.forget(normalizeSourcePath(uri));
    if (this.workspace.store.uris().length === 0) {
      this.snapshot.release();
      this.view = undefined;
    }
  }

  holding<T>(use: () => T): T {
    return this.snapshot.holding(use);
  }

  plan(): ProgramPlan {
    if (this.current?.generation !== this.workspace.store.generation) {
      this.current = planProgram(this.inputs);
    }
    return this.current;
  }

  viewOn(api: API): ProgramView {
    const plan = this.plan();
    const project = this.snapshot.projectOn(api, plan);
    if (this.view?.project !== project || this.view.plan !== plan) {
      this.view = new ProgramView(
        api,
        project,
        plan,
        this.paths,
        this.workspace.ambientLibUri,
        this.snapshot,
      );
    }
    return this.view;
  }

  importHooks(): ImportHooks {
    const plan = this.plan();
    if (this.hooks?.plan !== plan) {
      const readDocument = (uri: string): string | undefined =>
        plan.programTextOf(uri) ?? this.workspace.textOf(uri);
      markProjectedReader(readDocument, plan.insertionsOf);
      this.hooks = {
        plan,
        hooks: {
          readDocument,
          resolveImport: (fromUri, specifier) =>
            this.workspace.resolveImportUri(fromUri, specifier),
        },
      };
    }
    return this.hooks.hooks;
  }
}
