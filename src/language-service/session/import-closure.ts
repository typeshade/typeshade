import type { ImportSpecifierCache } from './import-specifier-cache.js';
import type { Workspace } from './workspace.js';

const TYPESCRIPT_FILE = /\.[mc]?tsx?$/;

export interface ImportEdge {
  readonly specifier: string;
  readonly uri: string;
  readonly readable: boolean;
}

export class ImportClosure {
  constructor(
    readonly uris: readonly string[],
    private readonly edges: ReadonlyMap<string, readonly ImportEdge[]>,
  ) {}

  edgesOf(uri: string): readonly ImportEdge[] {
    return this.edges.get(uri) ?? [];
  }

  dependenciesOf(uri: string): readonly string[] {
    const seen = new Set<string>();
    const visit = (from: string): void => {
      if (seen.has(from)) return;
      seen.add(from);
      for (const edge of this.edgesOf(from)) visit(edge.uri);
    };
    visit(uri);
    return [...seen];
  }
}

export function closureOf(workspace: Workspace, specifiers: ImportSpecifierCache): ImportClosure {
  const queue = [...workspace.store.uris()];
  const queued = new Set(queue);
  const uris: string[] = [];
  const edges = new Map<string, ImportEdge[]>();
  for (const uri of queue) {
    const text = workspace.textOf(uri);
    if (text === undefined) continue;
    uris.push(uri);
    const found: ImportEdge[] = [];
    for (const specifier of specifiers.specifiersOf(uri, text)) {
      const resolved = workspace.resolveImportUri(uri, specifier);
      if (resolved === undefined) continue;
      const readable = TYPESCRIPT_FILE.test(resolved) && workspace.textOf(resolved) !== undefined;
      found.push({ specifier, uri: resolved, readable });
      if (readable && !queued.has(resolved)) {
        queued.add(resolved);
        queue.push(resolved);
      }
    }
    edges.set(uri, found);
  }
  return new ImportClosure(uris, edges);
}
