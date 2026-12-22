import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import type { DocumentStore } from './document-store.js';
import type { RevisionClock } from './revision-clock.js';

interface ImportedDocument {
  readonly text: string;
  readonly revision: number;
}

export class ImportedDocuments {
  private reads = new Map<string, ImportedDocument | undefined>();
  private earlier = new Map<string, ImportedDocument>();
  private readAt = -1;

  constructor(
    private readonly store: DocumentStore,
    private readonly clock: RevisionClock,
    private readonly readDocument: (uri: string) => string | undefined,
  ) {}

  read(uri: string): ImportedDocument | undefined {
    uri = normalizeSourcePath(uri);
    this.forgetReadsOfEarlierGenerations();
    if (this.reads.has(uri)) return this.reads.get(uri);
    const text = this.readDocument(uri);
    const imported = text === undefined ? undefined : this.revised(uri, text);
    this.reads.set(uri, imported);
    return imported;
  }

  versionKeyOf(uri: string): string | undefined {
    const imported = this.read(uri);
    return imported === undefined ? undefined : `imported.${imported.revision}`;
  }

  private revised(uri: string, text: string): ImportedDocument {
    const before = this.earlier.get(uri);
    const imported = {
      text,
      revision: before?.text === text ? before.revision : this.clock.next(),
    };
    this.earlier.set(uri, imported);
    return imported;
  }

  private forgetReadsOfEarlierGenerations(): void {
    if (this.readAt === this.store.generation) return;
    this.readAt = this.store.generation;
    this.reads = new Map();
  }
}
