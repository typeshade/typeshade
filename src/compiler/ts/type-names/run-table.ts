export interface Keyed {
  readonly key: string;
}

export interface RunTable<E extends Keyed> {
  get(name: string): E | undefined;
  has(name: string): boolean;
  names(): readonly string[];
  replace(name: string, entry: E): void;
  add(readable: string, key: string, entry: (name: string) => E): string;
  isFirst(name: string, key: string): boolean;
}

const enterings: (() => () => void)[] = [];

export function runTable<E extends Keyed>(readAfterRun: boolean): RunTable<E> {
  let own = new Map<string, E>();
  const first = new Map<string, E>();
  enterings.push(() => {
    const enclosing = own;
    own = new Map();
    return () => (own = enclosing);
  });
  return {
    get: (name) => own.get(name) ?? first.get(name),
    has: (name) => own.has(name) || first.has(name),
    names: () => [...own.keys()],
    replace: (name, entry) => void own.set(name, entry),
    add(readable, key, entry) {
      let name = readable;
      for (let i = 1; (own.get(name)?.key ?? key) !== key; i++) name = `${readable}_${String(i)}`;
      if (!own.has(name)) own.set(name, entry(name));
      if (readAfterRun && !first.has(name)) first.set(name, own.get(name)!);
      return name;
    },
    isFirst: (name, key) => first.get(name)?.key === key,
  };
}

export function inTypeNameRun<T>(compile: () => T): T {
  const leavings = enterings.map((enter) => enter());
  try {
    return compile();
  } finally {
    for (const leave of leavings) leave();
  }
}
