import type { Expr } from '../../ir/nodes.js';

export type Names = ReadonlySet<string>;

const NONE: Names = new Set();

function pathOf(e: Expr): string | undefined {
  if (e.op === 'varref' || e.op === 'param') return `${e.name}/`;
  if (e.op === 'index') {
    const base = pathOf(e.base);
    return base === undefined || e.idx.op !== 'lit' ? undefined : `${base}${e.idx.value}/`;
  }
  if (e.op !== 'member') return undefined;
  const base = pathOf(e.base);
  if (base === undefined) return undefined;
  if (e.base.type.kind === 'struct') return `${base}${e.field}/`;
  const component = Math.max('xyzw'.indexOf(e.field), 'rgba'.indexOf(e.field));
  return e.field.length === 1 && component >= 0 ? `${base}${component}/` : undefined;
}

function addTo(map: Map<string, Set<string>>, key: string, names: Names): void {
  map.set(key, new Set([...(map.get(key) ?? NONE), ...names]));
}

export class DependenceState {
  constructor(
    private readonly variables = new Map<string, Set<string>>(),
    private readonly module = new Map<string, Set<string>>(),
    private readonly places = new Map<string, Set<string>>(),
    private readonly bindings = new Map<string, Set<string>>(),
  ) {}

  copy(): DependenceState {
    return new DependenceState(
      new Map(this.variables),
      new Map(this.module),
      new Map(this.places),
      new Map(this.bindings),
    );
  }

  entering(args: ReadonlyMap<string, Names>): DependenceState {
    const own = new Map([...args].map(([name, names]) => [name, new Set(names)]));
    return new DependenceState(
      own,
      new Map(this.module),
      new Map(this.places),
      new Map(this.bindings),
    );
  }

  leaving(end: DependenceState): DependenceState {
    return new DependenceState(
      this.variables,
      new Map(end.module),
      new Map(end.places),
      new Map(end.bindings),
    );
  }

  key(): string {
    const maps = [this.variables, this.module, this.places, this.bindings];
    return maps
      .map((m) =>
        [...m]
          .map(([k, v]) => `${k}:${[...v].sort().join()}`)
          .sort()
          .join(';'),
      )
      .join('|');
  }

  owns(name: string): boolean {
    return this.variables.has(name);
  }

  ofVariable(name: string): Names {
    return this.variables.get(name) ?? this.module.get(name) ?? NONE;
  }

  ofBinding(name: string): Set<string> {
    return new Set([name, ...(this.bindings.get(name) ?? NONE)]);
  }

  ofPlace(e: Expr): Names | undefined {
    const path = pathOf(e);
    if (path === undefined) return undefined;
    for (const [place, names] of this.places) if (path.startsWith(place)) return names;
    return undefined;
  }

  declare(name: string, names: Names): void {
    this.variables.set(name, new Set(names));
  }

  assign(name: string, names: Names, whole: boolean): void {
    const map = this.owns(name) ? this.variables : this.module;
    if (whole) map.set(name, new Set(names));
    else addTo(map, name, names);
  }

  store(target: Expr, root: string, names: Names, whole: boolean): void {
    addTo(this.bindings, root, names);
    const path = whole ? pathOf(target) : undefined;
    for (const place of [...this.places.keys()]) {
      if (!place.startsWith(`${root}/`)) continue;
      if (path === undefined || path.startsWith(place)) addTo(this.places, place, names);
      else if (place.startsWith(path)) this.places.delete(place);
    }
    const covered = path !== undefined && [...this.places.keys()].some((p) => path.startsWith(p));
    if (path !== undefined && !covered) this.places.set(path, new Set(names));
  }

  join(other: DependenceState): void {
    for (const [name, names] of other.variables) addTo(this.variables, name, names);
    for (const [name, names] of other.module) addTo(this.module, name, names);
    for (const [name, names] of other.bindings) addTo(this.bindings, name, names);
    for (const place of [...this.places.keys()]) {
      const names = other.places.get(place);
      if (names === undefined) this.places.delete(place);
      else addTo(this.places, place, names);
    }
  }
}
