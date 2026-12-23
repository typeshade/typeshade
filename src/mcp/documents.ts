import { isTypeshadeSource } from '../compiler/ts/source-file.js';
import { DocumentSync, type SyncHost } from '../language-service/document-sync.js';
import {
  createTypeshadeLanguageService,
  type TypeshadeLanguageService,
} from '../language-service/service.js';
import type { Workspace } from './workspace.js';

export interface OpenedFile {
  readonly uri: string;
  readonly text: string;
  readonly isShader: boolean;
}

export class DiskDocuments {
  readonly shade: TypeshadeLanguageService;
  private readonly sync: DocumentSync;
  private readonly reads = new Map<string, string | undefined>();
  private readonly versions = new Map<string, string>();
  private inlineCount = 0;

  constructor(private readonly workspace: Workspace) {
    this.shade = createTypeshadeLanguageService({
      readDocument: (uri) => this.sync.readDocument(uri),
    });
    const host: SyncHost = {
      getScriptVersion: (uri) => {
        let version = this.versions.get(uri);
        if (version === undefined) {
          const text = this.readOnce(uri);
          version = text === undefined ? '' : this.workspace.files.hash(text);
          this.versions.set(uri, version);
        }
        return version;
      },
      getScriptSnapshot: (uri) => {
        const text = this.readOnce(uri);
        if (text === undefined) return undefined;
        return { getLength: () => text.length, getText: (start, end) => text.slice(start, end) };
      },
      getScriptFileNames: () => [],
      readFile: (uri) => this.readOnce(uri),
    };
    this.sync = new DocumentSync((_, text) => isTypeshadeSource(text), host, this.shade);
  }

  beginRequest(): void {
    this.reads.clear();
    this.versions.clear();
  }

  open(path: string): OpenedFile {
    const uri = this.workspace.uri(path);
    const text = this.readOnce(uri) ?? '';
    const isShader = isTypeshadeSource(text);
    this.sync.sync(uri, isShader);
    return { uri, text, isShader };
  }

  withInline<T>(text: string, use: (file: OpenedFile) => T): T {
    const uri = `${this.workspace.uri(this.workspace.roots[0]!)}/typeshade-inline-${++this.inlineCount}.shade.ts`;
    const isShader = isTypeshadeSource(text);
    this.shade.openDocument(uri, text, 1);
    try {
      return use({ uri, text, isShader });
    } finally {
      this.shade.closeDocument(uri);
    }
  }

  private readOnce(uri: string): string | undefined {
    if (!this.reads.has(uri)) this.reads.set(uri, this.workspace.read(uri));
    return this.reads.get(uri);
  }
}
