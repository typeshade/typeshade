import { beginsWithDirective } from '../../compiler/ts/link/module-syntax.js';
import type { ImportSpecifierCache } from './import-specifier-cache.js';
import type { PlainReads } from './plain-reads.js';
import type { Workspace } from './workspace.js';

const PROGRAM_FILE = /\.[mc]?[jt]sx?$/;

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

function plainEdgesOf(workspace: Workspace, plain: PlainReads): Map<string, ImportEdge[]> {
  const edges = new Map<string, ImportEdge[]>();
  for (const uri of workspace.store.uris()) {
    const text = workspace.textOf(uri);
    if (text === undefined || !beginsWithDirective(uri, text)) continue;
    for (const [from, found] of plain.of(workspace, uri, text)) {
      edges.set(from, [...(edges.get(from) ?? []), ...found]);
    }
  }
  return edges;
}

export function closureOf(
  workspace: Workspace,
  specifiers: ImportSpecifierCache,
  plain: PlainReads,
): ImportClosure {
  const queue = [...workspace.store.uris()];
  const queued = new Set(queue);
  const followed = new Set(queue);
  const uris: string[] = [];
  const edges = new Map<string, ImportEdge[]>();
  const plainEdges = plainEdgesOf(workspace, plain);
  const enqueue = (edge: ImportEdge): void => {
    if (!edge.readable || queued.has(edge.uri)) return;
    queued.add(edge.uri);
    queue.push(edge.uri);
  };
  for (const uri of queue) {
    const text = workspace.textOf(uri);
    if (text === undefined) continue;
    uris.push(uri);
    const shader = beginsWithDirective(uri, text);
    if (!shader && !followed.has(uri)) {
      const found = plainEdges.get(uri) ?? [];
      edges.set(uri, found);
      found.forEach(enqueue);
      continue;
    }
    const found: ImportEdge[] = [];
    for (const specifier of specifiers.specifiersOf(uri, text)) {
      const resolved = workspace.resolveImportUri(uri, specifier);
      if (resolved === undefined) continue;
      const readable = PROGRAM_FILE.test(resolved) && workspace.textOf(resolved) !== undefined;
      if (!shader) followed.add(resolved);
      found.push({ specifier, uri: resolved, readable });
    }
    edges.set(uri, found);
    found.forEach(enqueue);
  }
  return new ImportClosure(uris, edges);
}
