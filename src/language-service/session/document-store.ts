import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import type { RevisionClock } from './revision-clock.js';

interface StoredDocument {
  readonly text: string;
  readonly version: number;
  readonly revision: number;
}

export class DocumentStore {
  private readonly documents = new Map<string, StoredDocument>();
  private nextVersion = 1;
  private changes = 0;

  constructor(
    private readonly clock: RevisionClock,
    private readonly ignoredUri: string | undefined,
  ) {}

  get generation(): number {
    return this.changes;
  }

  store(uri: string, text: string, version: number | undefined): void {
    uri = normalizeSourcePath(uri);
    if (uri === this.ignoredUri) return;
    const current = this.documents.get(uri);
    const revision =
      current !== undefined && current.text === text ? current.revision : this.clock.next();
    this.documents.set(uri, { text, version: version ?? this.nextVersion++, revision });
    this.changes++;
  }

  close(uri: string): void {
    this.documents.delete(normalizeSourcePath(uri));
    this.changes++;
  }

  has(uri: string): boolean {
    return this.documents.has(normalizeSourcePath(uri));
  }

  textOf(uri: string): string | undefined {
    return this.documents.get(normalizeSourcePath(uri))?.text;
  }

  versionKeyOf(uri: string): string | undefined {
    const stored = this.documents.get(normalizeSourcePath(uri));
    return stored === undefined ? undefined : `${stored.version}.${stored.revision}`;
  }

  uris(): readonly string[] {
    return [...this.documents.keys()];
  }
}
