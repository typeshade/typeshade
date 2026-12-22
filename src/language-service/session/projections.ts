import type { Projection } from '../projection.js';
import { projectText } from '../projection/project-text.js';
import { vectorTypeArgumentsAsShortNames } from '../projection/vector-type-arguments.js';
import type { ImportClosure } from './import-closure.js';
import type { Workspace } from './workspace.js';

interface CachedProjection {
  readonly projection: Projection;
  readonly versionKey: string;
  readonly against: string;
}

export class Projections {
  private readonly cache = new Map<string, CachedProjection>();

  constructor(private readonly workspace: Workspace) {}

  projectionOf(uri: string, closure: ImportClosure): Projection | undefined {
    const text = this.workspace.store.textOf(uri);
    if (text === undefined) return undefined;
    const versionKey = this.workspace.versionKeyOf(uri);
    const dependencies = closure.dependenciesOf(uri);
    const against = dependencies
      .slice(1)
      .map((dependency) => `${dependency}@${this.workspace.versionKeyOf(dependency)}`)
      .join('|');
    const cached = this.cache.get(uri);
    if (cached?.versionKey === versionKey && cached.against === against) return cached.projection;
    const { projection, isAnalysisLost } = projectText(text, uri, this.workspace.importHooks, () =>
      dependencies.some((dependency) => this.isRewritten(dependency)),
    );
    if (isAnalysisLost) this.cache.delete(uri);
    else this.cache.set(uri, { projection, versionKey, against });
    return projection;
  }

  private isRewritten(uri: string): boolean {
    const written = this.workspace.textOf(uri);
    const projected = this.cache.get(uri)?.projection.projected ?? written;
    return projected !== undefined && vectorTypeArgumentsAsShortNames(projected) !== written;
  }

  forget(uri: string): void {
    this.cache.delete(uri);
  }
}
