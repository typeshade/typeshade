import {
  either,
  keyOf,
  mapParts,
  withoutTags,
  withStaleCopies,
  type Shape,
  type Unset,
} from './shape.js';

function copiesIn(s: Shape, isItself: boolean, object: string, field: string, stale: Unset): Shape {
  return isItself
    ? mapParts(s, (part) => withStaleCopies(part, object, field, stale))
    : withStaleCopies(s, object, field, stale);
}

export class State {
  private constructor(
    private readonly locals: Map<string, Shape>,
    private readonly globals: Map<string, Shape>,
  ) {}

  static entering(
    params: Iterable<readonly [string, Shape]>,
    caller: State | undefined,
    names: ReadonlySet<string>,
  ): State {
    return new State(
      new Map(params),
      new Map([...(caller?.globals ?? [])].filter(([name]) => names.has(name))),
    );
  }

  read(name: string): Shape {
    return this.locals.get(name) ?? this.globals.get(name) ?? 'set';
  }

  hasLocal(name: string): boolean {
    return this.locals.has(name);
  }

  declare(name: string, shape: Shape): void {
    this.locals.set(name, shape);
  }

  write(name: string, shape: Shape): void {
    (this.locals.has(name) ? this.locals : this.globals).set(name, shape);
  }

  takeGlobalsOf(other: State): void {
    for (const [n, shape] of other.globals) this.globals.set(n, shape);
  }

  markCopies(
    object: string,
    field: string,
    itself: string,
    stale: (variable: string | undefined) => Unset,
  ): void {
    for (const names of [this.locals, this.globals])
      for (const [n, shape] of names)
        names.set(
          n,
          copiesIn(shape, n === itself, object, field, stale(n === itself ? undefined : n)),
        );
  }

  forget(object: string): void {
    for (const [n, shape] of this.globals) this.globals.set(n, withoutTags(shape, object));
  }

  get leavesUnset(): boolean {
    return [...this.globals.values()].some((shape) => withoutTags(shape) !== 'set');
  }

  allSet(): State {
    const names = (m: ReadonlyMap<string, Shape>): Map<string, Shape> =>
      new Map([...m.keys()].map((name) => [name, 'set']));
    return new State(names(this.locals), names(this.globals));
  }

  copy(): State {
    return new State(new Map(this.locals), new Map(this.globals));
  }

  become(ends: readonly State[]): void {
    const merge = (into: Map<string, Shape>, from: readonly ReadonlyMap<string, Shape>[]): void => {
      const names = new Set(from.flatMap((m) => [...m.keys()]));
      const merged = [...names].map(
        (n) => [n, from.map((m) => m.get(n) ?? 'set').reduce(either)] as const,
      );
      into.clear();
      for (const [n, shape] of merged) into.set(n, shape);
    };
    merge(
      this.locals,
      ends.map((e) => new Map(e.locals)),
    );
    merge(
      this.globals,
      ends.map((e) => new Map(e.globals)),
    );
  }

  get key(): string {
    const of = (m: ReadonlyMap<string, Shape>): string =>
      [...m]
        .filter(([, s]) => s !== 'set')
        .map(([n, s]) => `${n}=${keyOf(s)}`)
        .sort()
        .join(';');
    return `${of(this.locals)}|${of(this.globals)}`;
  }
}
