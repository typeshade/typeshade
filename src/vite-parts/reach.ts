export interface Resolution {
  readonly id: string;
  readonly external?: unknown;
}

export interface ParsedModule {
  readonly id: string;
  readonly importedIdResolutions: readonly Resolution[];
  readonly dynamicallyImportedIdResolutions: readonly Resolution[];
}

export type Keep = (id: string, keep: boolean) => void;

type Edges = Map<string, string[]>;

const listOf = (map: Edges, key: string): string[] => {
  let list = map.get(key);
  if (list === undefined) map.set(key, (list = []));
  return list;
};

function spread(
  start: string,
  seen: Set<string>,
  edges: Edges,
  visit: (id: string) => void = () => {},
): void {
  if (seen.has(start)) return;
  seen.add(start);
  const added = [start];
  for (const id of added) {
    visit(id);
    for (const next of edges.get(id) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      added.push(next);
    }
  }
}

export function reachOfParts(
  isRegistry: (id: string) => boolean,
  isVirtual: (id: string) => boolean,
) {
  const parsed = new Set<string>();
  const pending = new Set<string>();
  const imports: Edges = new Map();
  const importers: Edges = new Map();
  const uses: Edges = new Map();
  const aboveRegistry = new Set<string>();
  const withDevice = new Set<string>();
  const reached = new Set<string>();
  const unreached = new Set<string>();
  let decided = false;

  const reachVirtual = (virtual: string, keep: Keep): void => {
    reached.add(virtual);
    if (unreached.delete(virtual)) keep(virtual, true);
  };
  const giveDevice = (id: string, keep: Keep): void =>
    spread(id, withDevice, imports, (module) => {
      for (const virtual of uses.get(module) ?? []) reachVirtual(virtual, keep);
    });
  const reachRegistry = (id: string, keep: Keep): void =>
    spread(id, aboveRegistry, importers, (module) => giveDevice(module, keep));

  const addEdge = (from: string, to: string, keep: Keep): void => {
    listOf(imports, from).push(to);
    listOf(importers, to).push(from);
    if (withDevice.has(from)) giveDevice(to, keep);
    if (aboveRegistry.has(to)) reachRegistry(from, keep);
  };

  return {
    reset(): void {
      for (const set of [parsed, pending, aboveRegistry, withDevice, reached, unreached])
        set.clear();
      for (const map of [imports, importers, uses]) map.clear();
      decided = false;
    },
    parsed(module: ParsedModule, keep: Keep): void {
      const { id } = module;
      parsed.add(id);
      pending.delete(id);
      if (isVirtual(id)) {
        if (!reached.has(id)) unreached.add(id);
        keep(id, true);
      } else {
        if (isRegistry(id)) reachRegistry(id, keep);
        for (const { id: child, external } of [
          ...module.importedIdResolutions,
          ...module.dynamicallyImportedIdResolutions,
        ]) {
          if (external) continue;
          if (!parsed.has(child)) pending.add(child);
          if (!isVirtual(child)) addEdge(id, child, keep);
          else {
            listOf(uses, id).push(child);
            if (withDevice.has(id)) reachVirtual(child, keep);
          }
        }
      }
      const complete = pending.size === 0;
      if (!complete && !decided) return;
      for (const virtual of unreached) keep(virtual, !complete);
      decided = complete;
    },
  };
}
