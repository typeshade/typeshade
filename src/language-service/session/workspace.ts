import type { ImportHooks } from '../../compiler/ts/link.js';
import { writtenTarget } from '../../compiler/ts/link/plain/library.js';
import { normalizeSourcePath, resolveSpecifierFile } from '../../compiler/ts/specifier.js';
import { SHADE_DTS } from '../ambient.js';
import type { TypeshadeLanguageServiceHost } from '../service/types.js';
import { DocumentStore } from './document-store.js';
import { ImportedDocuments } from './imported-documents.js';
import { isPackageJson, PackageManifests } from './package-manifests.js';
import { RevisionClock } from './revision-clock.js';

export class Workspace {
  readonly ambientLib: string;
  readonly ambientLibUri: string | undefined;
  readonly store: DocumentStore;
  readonly manifests: PackageManifests;
  private readonly imported: ImportedDocuments;
  private resolutions = new Map<string, string | undefined>();
  private resolvedAt = -1;
  private readonly resolveImport: (fromUri: string, specifier: string) => string | undefined;

  constructor(host: TypeshadeLanguageServiceHost, clock: RevisionClock = new RevisionClock()) {
    const readDocument = host.readDocument ?? (() => undefined);
    this.ambientLib = host.ambientLib ?? SHADE_DTS;
    this.ambientLibUri =
      host.ambientLibUri === undefined ? undefined : normalizeSourcePath(host.ambientLibUri);
    this.store = new DocumentStore(clock, this.ambientLibUri);
    this.manifests = new PackageManifests(this.store, readDocument);
    this.imported = new ImportedDocuments(this.store, clock, readDocument);
    this.resolveImport =
      host.resolveImport ??
      ((fromUri, specifier) => resolveSpecifierFile(fromUri, specifier, this.manifests.read));
  }

  readonly importHooks: ImportHooks = {
    readDocument: (uri) => this.textOf(uri),
    resolveImport: (fromUri, specifier) => this.resolveImportUri(fromUri, specifier),
  };

  textOf(uri: string): string | undefined {
    return (
      this.store.textOf(uri) ??
      (isPackageJson(normalizeSourcePath(uri))
        ? this.manifests.read(uri)
        : this.imported.read(uri)?.text)
    );
  }

  isOpen(uri: string): boolean {
    return this.store.has(uri);
  }

  resolveImportUri(fromUri: string, specifier: string): string | undefined {
    if (this.resolvedAt !== this.store.generation) {
      this.resolvedAt = this.store.generation;
      this.resolutions = new Map();
    }
    const key = `${fromUri}\0${specifier}`;
    if (!this.resolutions.has(key)) {
      const resolved = this.resolveImport(normalizeSourcePath(fromUri), specifier);
      this.resolutions.set(
        key,
        resolved === undefined
          ? undefined
          : writtenTarget(normalizeSourcePath(resolved), specifier, (uri) => this.textOf(uri)),
      );
    }
    return this.resolutions.get(key);
  }

  versionKeyOf(uri: string): string {
    return this.store.versionKeyOf(uri) ?? this.imported.versionKeyOf(uri) ?? '0';
  }
}
