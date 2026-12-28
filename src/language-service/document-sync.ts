import type { TypeshadeLanguageService } from './service.js';

/** What {@link DocumentSync} reads from its host: script texts, their versions, the project's
 *  file set, and a version that changes whenever that set might have. `getScriptFileNames` is
 *  read only when the host has `getProjectVersion`; without it no document is closed for leaving
 *  the project.
 *
 *  Exported from `typeshade/language-service`. */
export interface SyncHost {
  getScriptVersion(fileName: string): string;
  getScriptSnapshot(
    fileName: string,
  ): { getText(start: number, end: number): string; getLength(): number } | undefined;
  getScriptFileNames(): string[];
  readFile?(fileName: string): string | undefined;
  getProjectVersion?(): string;
}

/** Mirrors a host's documents into a `TypeshadeLanguageService`. The MCP server feeds it from the
 *  disk, and a tsserver plugin would feed it from tsserver's snapshots. The owner supplies the rule
 *  for "is this text a shader". Every entry point is cheap when nothing changed.
 *
 *  Exported from `typeshade/language-service`. */
export class DocumentSync {
  private readonly open = new Map<string, string>();
  private readonly served = new Set<string>();
  private projectVersion = '';
  private nextVersion = 1;

  constructor(
    private readonly hasDirective: (fileName: string, text: string) => boolean,
    private readonly host: SyncHost,
    private readonly shade: TypeshadeLanguageService,
  ) {}

  /** Brings `fileName` into the TypeShade program, or takes it back out.
   *
   *  `isTypeshade` says whether it carries the directive now. Returns true when the service
   *  holds the file and may be asked about it. */
  sync(fileName: string, isTypeshade: boolean): boolean {
    this.pruneIfProjectChanged();
    if (!isTypeshade) {
      this.served.delete(fileName);
      if (this.open.delete(fileName)) this.shade.closeDocument(fileName);
      return false;
    }
    this.refreshOthers(fileName);
    return this.send(fileName);
  }

  /** Reads a file the service asked for because an open shader imports it, or a package's
   *  `package.json`. Only a file with the directive is served. Returns undefined to leave the
   *  import unresolved. */
  readDocument = (uri: string): string | undefined => {
    if (uri === 'package.json' || uri.endsWith('/package.json')) return this.host.readFile?.(uri);
    if (this.open.has(uri)) return this.textOf(uri);
    const text = this.textOf(uri);
    if (text === undefined) return undefined;
    if (!this.hasDirective(uri, text)) return undefined;
    this.served.add(uri);
    return text;
  };

  /** Every document the service holds. */
  openFileNames(): readonly string[] {
    return [...this.open.keys()];
  }

  private send(fileName: string): boolean {
    const version = this.host.getScriptVersion(fileName);
    if (this.open.get(fileName) === version) return true;
    const text = this.textOf(fileName);
    if (text === undefined) {
      if (this.open.delete(fileName)) this.shade.closeDocument(fileName);
      return false;
    }
    const documentVersion = this.nextVersion++;
    if (this.open.has(fileName)) this.shade.updateDocument(fileName, text, documentVersion);
    else this.shade.openDocument(fileName, text, documentVersion);
    this.open.set(fileName, version);
    this.served.delete(fileName);
    return true;
  }

  private refreshOthers(except: string): void {
    for (const uri of [...this.open.keys()]) {
      if (uri !== except) this.send(uri);
    }
    for (const uri of [...this.served]) this.send(uri);
  }

  private pruneIfProjectChanged(): void {
    const version = this.host.getProjectVersion?.();
    if (version === undefined || version === this.projectVersion) return;
    this.projectVersion = version;
    const inProject = new Set(this.host.getScriptFileNames());
    for (const fileName of [...this.open.keys()]) {
      if (!inProject.has(fileName)) {
        this.open.delete(fileName);
        this.served.delete(fileName);
        this.shade.closeDocument(fileName);
      }
    }
  }

  private textOf(fileName: string): string | undefined {
    const snapshot = this.host.getScriptSnapshot(fileName);
    if (snapshot !== undefined) return snapshot.getText(0, snapshot.getLength());
    return this.host.readFile?.(fileName);
  }
}
