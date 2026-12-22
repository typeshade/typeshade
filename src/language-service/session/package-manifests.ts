import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import type { DocumentStore } from './document-store.js';

export const isPackageJson = (uri: string): boolean =>
  uri === 'package.json' || uri.endsWith('/package.json');

export class PackageManifests {
  private manifests = new Map<string, string | undefined>();
  private readAt = -1;

  constructor(
    private readonly store: DocumentStore,
    private readonly readDocument: (uri: string) => string | undefined,
  ) {}

  readonly read = (uri: string): string | undefined => {
    uri = normalizeSourcePath(uri);
    if (!isPackageJson(uri)) return undefined;
    if (this.readAt !== this.store.generation) {
      this.readAt = this.store.generation;
      this.manifests = new Map();
    }
    if (!this.manifests.has(uri)) {
      this.manifests.set(uri, this.store.textOf(uri) ?? this.readDocument(uri));
    }
    return this.manifests.get(uri);
  };
}
