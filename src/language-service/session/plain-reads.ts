import { linkProgram } from '../../compiler/ts/link.js';
import { discoverFiles } from '../../compiler/ts/link/discovery.js';
import type { ImportHooks } from '../../compiler/ts/link/types.js';
import type { ImportEdge } from './import-closure.js';
import type { Workspace } from './workspace.js';

export type PlainEdges = ReadonlyMap<string, readonly ImportEdge[]>;

interface Linked {
  readonly texts: ReadonlyMap<string, string | undefined>;
  readonly edges: PlainEdges;
}

function linkedBy(workspace: Workspace, uri: string, text: string): Linked {
  const texts = new Map<string, string | undefined>([[uri, text]]);
  const edges = new Map<string, ImportEdge[]>();
  const hooks: ImportHooks = {
    readDocument: (name) => {
      const read = workspace.textOf(name);
      texts.set(name, read);
      return read;
    },
    resolveImport: (from, specifier) => {
      const target = workspace.resolveImportUri(from, specifier);
      if (target === undefined) return undefined;
      const found = edges.get(from) ?? [];
      if (!found.some((edge) => edge.specifier === specifier)) {
        const readable = workspace.textOf(target) !== undefined;
        edges.set(from, [...found, { specifier, uri: target, readable }]);
      }
      return target;
    },
  };
  const roots = [{ fileName: uri, text }];
  if (discoverFiles(roots, hooks).plain.length > 0) linkProgram(roots, hooks);
  return { texts, edges };
}

export class PlainReads {
  private readonly byUri = new Map<string, Linked>();

  of(workspace: Workspace, uri: string, text: string): PlainEdges {
    let linked = this.byUri.get(uri);
    const stale =
      linked === undefined ||
      [...linked.texts].some(([name, read]) => name !== uri && workspace.textOf(name) !== read) ||
      linked.texts.get(uri) !== text;
    if (stale) {
      linked = linkedBy(workspace, uri, text);
      this.byUri.set(uri, linked);
    }
    return linked!.edges;
  }
}
