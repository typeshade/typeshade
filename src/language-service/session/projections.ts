import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { Projection } from '../projection.js';
import { hiddenMemberInsertions, mayHideMembers } from '../projection/hidden-members.js';
import { projectText } from '../projection/project-text.js';
import { vectorTypeArgumentsAsShortNames } from '../projection/vector-type-arguments.js';
import type { ImportClosure } from './import-closure.js';
import type { Workspace } from './workspace.js';

interface CachedProjection {
  readonly projection: Projection;
  readonly versionKey: string;
  readonly against: string;
}

const CLOSED = 'closed';

export class Projections {
  private readonly cache = new Map<string, CachedProjection>();

  constructor(private readonly workspace: Workspace) {}

  projectionOf(uri: string, closure: ImportClosure): Projection | undefined {
    const text = this.workspace.store.textOf(uri);
    if (text === undefined) return this.projectionOfClosed(uri);
    const versionKey = this.workspace.versionKeyOf(uri);
    const dependencies = closure.dependenciesOf(uri);
    const against = dependencies
      .slice(1)
      .map((dependency) => `${dependency}@${this.workspace.versionKeyOf(dependency)}`)
      .join('|');
    const cached = this.cache.get(uri);
    if (cached?.versionKey === versionKey && cached.against === against) return cached.projection;
    const projection = projectText(text, uri, this.workspace.importHooks, () =>
      dependencies.some((dependency) => this.isRewritten(dependency)),
    );
    this.cache.set(uri, { projection, versionKey, against });
    return projection;
  }

  private projectionOfClosed(uri: string): Projection | undefined {
    const text = this.workspace.textOf(uri);
    if (text === undefined || !mayHideMembers(text)) return undefined;
    const versionKey = this.workspace.versionKeyOf(uri);
    const cached = this.cache.get(uri);
    if (cached?.versionKey === versionKey && cached.against === CLOSED) return cached.projection;
    const projection = new Projection(text, hiddenMemberInsertions(parseSourceFile(uri, text)));
    this.cache.set(uri, { projection, versionKey, against: CLOSED });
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
