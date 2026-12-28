export interface Resolution {
  readonly id: string;
  readonly external?: unknown;
}

export interface ParsedModule {
  readonly id: string;
  readonly importedIdResolutions: readonly Resolution[];
  readonly dynamicallyImportedIdResolutions: readonly Resolution[];
}

export interface PartImport {
  readonly part: string;
  readonly word: boolean;
  readonly device: boolean;
}

export interface Modules {
  isRegistry(id: string): boolean;
  isPackage(id: string): boolean;
  partImport(id: string): PartImport | undefined;
}

export interface Graph {
  isEntry(id: string): boolean;
  keep(id: string, keep: boolean): void;
}

interface Node {
  readonly imports: readonly string[];
  readonly statics: readonly string[];
  readonly parts: readonly string[];
}

type Edges = (id: string) => readonly string[];

function closure(start: Iterable<string>, edges: Edges): Set<string> {
  const seen = new Set(start);
  for (const id of seen) for (const next of edges(id)) seen.add(next);
  return seen;
}

export function reachOfParts(modules: Modules) {
  const nodes = new Map<string, Node>();
  const partImports = new Map<string, PartImport>();
  const imported = new Set<string>();
  const pending = new Set<string>();
  const loading = new Set<string>();
  let decided = false;

  const importsOf: Edges = (id) => nodes.get(id)?.imports ?? [];
  const staticsOf: Edges = (id) => nodes.get(id)?.statics ?? [];
  const partsOf = (id: string): readonly string[] => nodes.get(id)?.parts ?? [];

  const loadsDevice = (id: string): boolean =>
    partsOf(id).some((part) => partImports.get(part)?.device);

  const importsRuntime = (id: string, above: ReadonlySet<string>): boolean =>
    importsOf(id).some((child) => above.has(child) && modules.isPackage(child));

  const mayGiveDeviceUnseen = (id: string, above: ReadonlySet<string>): boolean =>
    !modules.isPackage(id) && !loadsDevice(id) && importsRuntime(id, above);

  function needed(isEntry: Graph['isEntry']): Set<string> {
    const registries = [...nodes.keys()].filter((id) => modules.isRegistry(id));
    const reaching = (edges: Edges): Set<string> => {
      const importers = new Map<string, string[]>();
      for (const id of nodes.keys())
        for (const child of edges(id)) {
          const list = importers.get(child);
          if (list === undefined) importers.set(child, [id]);
          else list.push(id);
        }
      return closure(registries, (id) => importers.get(id) ?? []);
    };
    const above = reaching(importsOf);
    const loaded = reaching(staticsOf);
    const entries = [...nodes.keys()].filter((id) => isEntry(id) || !imported.has(id));
    const lazy = [...nodes.keys()].flatMap((id) =>
      importsOf(id).filter((child) => !staticsOf(id).includes(child)),
    );
    const bare = closure(
      [...entries, ...lazy].filter((id) => !loaded.has(id)),
      staticsOf,
    );
    const unseen = new Set([...nodes.keys()].filter((id) => mayGiveDeviceUnseen(id, above)));
    const on = new Set<string>();
    for (const entry of entries) {
      if (!above.has(entry)) continue;
      const reached = [...closure([entry], importsOf)];
      const always = reached.some((id) => unseen.has(id));
      const moved = new Set<string>();
      for (const id of reached)
        for (const virtual of partsOf(id)) {
          const { part, word } = partImports.get(virtual)!;
          if (!word) continue;
          if (always || !bare.has(id)) on.add(virtual);
          else moved.add(part);
        }
      if (moved.size === 0) continue;
      for (const id of reached.filter((module) => importsRuntime(module, above)))
        for (const virtual of partsOf(id)) {
          const { part, device } = partImports.get(virtual)!;
          if (device && moved.has(part)) on.add(virtual);
        }
    }
    return on;
  }

  const assumed = (virtual: string): boolean => partImports.get(virtual)!.word;

  return {
    loading(id: string): void {
      loading.add(id);
    },
    parsed(module: ParsedModule, graph: Graph): void {
      const { id } = module;
      loading.delete(id);
      pending.delete(id);
      const idsOf = (list: readonly Resolution[]): string[] =>
        list.flatMap((child) => (child.external ? [] : [child.id]));
      const statics = idsOf(module.importedIdResolutions);
      const children = [...statics, ...idsOf(module.dynamicallyImportedIdResolutions)];
      for (const child of children) {
        imported.add(child);
        if (child !== id && !nodes.has(child) && !partImports.has(child)) pending.add(child);
      }
      const own = modules.partImport(id);
      if (own !== undefined) partImports.set(id, own);
      else
        nodes.set(id, {
          imports: children.filter((child) => modules.partImport(child) === undefined),
          statics: statics.filter((child) => modules.partImport(child) === undefined),
          parts: children.filter((child) => modules.partImport(child) !== undefined),
        });
      if (pending.size === 0 && loading.size === 0) {
        const on = needed(graph.isEntry);
        for (const virtual of partImports.keys()) graph.keep(virtual, on.has(virtual));
        decided = true;
      } else if (decided) {
        for (const virtual of partImports.keys()) graph.keep(virtual, assumed(virtual));
        decided = false;
      } else if (own !== undefined) graph.keep(id, assumed(id));
    },
  };
}
