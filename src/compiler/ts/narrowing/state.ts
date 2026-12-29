import type { Expression, Node } from 'typescript/ast';
import { isUndefinedLiteral } from '../optional/syntax.js';
import type { Stores } from './clearing.js';

export interface Clearing {
  readonly of: Tracked;
  readonly by: Node;
  readonly isCopied: boolean;
}

interface Marks {
  readonly stale?: boolean;
  readonly clearing?: Clearing | undefined;
}

export interface States extends Marks {
  readonly states: number;
}

interface Sources extends Marks {
  readonly sources: readonly (Expression | null)[];
}

export type Narrowing = 'absent' | States | Sources;

export interface Tracked {
  readonly name: string;
  readonly isConst: boolean;
  readonly root?: Tracked;
  readonly path?: string;
  readonly paths?: Map<string, Tracked>;
}

export function pathOf(root: Tracked, path: string): Tracked {
  const base = root.root ?? root;
  const paths = (base as { paths?: Map<string, Tracked> }).paths ?? new Map<string, Tracked>();
  (base as { paths?: Map<string, Tracked> }).paths = paths;
  let t = paths.get(path);
  if (t === undefined) {
    t = { name: `${base.name}.${path}`, isConst: false, root: base, path };
    paths.set(path, t);
  }
  return t;
}

const under = (t: Tracked, root: Tracked, prefix: string): boolean =>
  t.root === root &&
  t.path !== undefined &&
  (prefix === '' || t.path === prefix || t.path.startsWith(`${prefix}.`));

export const clearUnder = (s: State, root: Tracked, prefix: string): State => {
  if (s === null) return s;
  let out: Map<Tracked, Narrowing> | undefined;
  for (const t of s.keys()) {
    if (under(t, root, prefix)) {
      out ??= new Map(s);
      out.delete(t);
    }
  }
  return out ?? s;
};

export type State = ReadonlyMap<Tracked, Narrowing> | null;

export interface Facts {
  readonly t: ReadonlyMap<Tracked, States>;
  readonly f: ReadonlyMap<Tracked, States>;
}

export interface Target {
  readonly label: string | undefined;
  readonly loop: boolean;
  readonly breaks: State[];
  readonly continues: State[];
}

export const NO_FACTS: Facts = { t: new Map(), f: new Map() };

const marks = (stale: boolean, clearing: Clearing | undefined): Marks => ({
  ...(stale ? { stale } : {}),
  ...(clearing !== undefined ? { clearing } : {}),
});

export const assigned = (
  e: Expression,
  stale: boolean,
  clearing: Clearing | undefined,
): Narrowing => (isUndefinedLiteral(e) ? 'absent' : { sources: [e], ...marks(stale, clearing) });

const sameClearing = (a: Clearing | undefined, b: Clearing | undefined): boolean =>
  a?.by === b?.by && a?.isCopied === b?.isCopied;

const same = (a: Narrowing, b: Narrowing): boolean => {
  if (a === 'absent' || b === 'absent') return a === b;
  if (a.stale !== b.stale || !sameClearing(a.clearing, b.clearing)) return false;
  if ('states' in a || 'states' in b)
    return 'states' in a && 'states' in b && a.states === b.states;
  return a.sources.length === b.sources.length && a.sources.every((x) => b.sources.includes(x));
};

export const laterClearing = (
  a: Clearing | undefined,
  b: Clearing | undefined,
): Clearing | undefined => (a === undefined || (b !== undefined && b.by.pos > a.by.pos) ? b : a);

const marksOfEither = (a: Marks, b: Marks): Marks =>
  marks(a.stale === true || b.stale === true, laterClearing(a.clearing, b.clearing));

export const eitherStates = (a: States, b: States): States => ({
  states: a.states | b.states,
  ...marksOfEither(a, b),
});

const meet = (a: Narrowing, b: Narrowing): Narrowing | undefined => {
  if (a === 'absent' || b === 'absent') return a === b ? 'absent' : undefined;
  if ('states' in a || 'states' in b)
    return 'states' in a && 'states' in b ? eitherStates(a, b) : undefined;
  const sources = [...a.sources];
  for (const x of b.sources) if (!sources.includes(x)) sources.push(x);
  return { sources, ...marksOfEither(a, b) };
};

export const join = (a: State, b: State): State => {
  if (a === null) return b;
  if (b === null) return a;
  const out = new Map<Tracked, Narrowing>();
  for (const [t, n] of a) {
    const m = b.get(t);
    if (m === undefined) continue;
    const met = meet(n, m);
    if (met !== undefined) out.set(t, met);
  }
  return out;
};

export const joinAll = (states: readonly State[]): State =>
  states.reduce<State>((acc, s) => join(acc, s), null);

export const equal = (a: State, b: State): boolean => {
  if (a === null || b === null) return a === b;
  if (a.size !== b.size) return false;
  for (const [t, n] of a) {
    const m = b.get(t);
    if (m === undefined || !same(n, m)) return false;
  }
  return true;
};

export const set = (s: State, t: Tracked, n: Narrowing | undefined): State => {
  if (s === null) return s;
  const out = new Map(s);
  if (n === undefined) out.delete(t);
  else out.set(t, n);
  return out;
};

export const apply = (s: State, facts: ReadonlyMap<Tracked, States>): State => {
  if (s === null || facts.size === 0) return s;
  const out = new Map(s);
  for (const [t, n] of facts) {
    const old = out.get(t);
    out.set(t, refined(typeof old === 'object' && 'states' in old ? old : undefined, n));
  }
  return out;
};

export const isStale = (n: Narrowing | undefined): boolean =>
  typeof n === 'object' && n.stale === true;

export const clearingOf = (n: Narrowing | undefined): Clearing | undefined =>
  typeof n === 'object' ? n.clearing : undefined;

export const withoutClearing = (n: Narrowing): Narrowing =>
  typeof n === 'object' ? { ...n, clearing: undefined } : n;

export const refined = (old: States | undefined, n: States): States => ({
  ...n,
  states: (old ?? n).states & n.states,
});

export const sameStates = (a: States | undefined, b: States): boolean => a?.states === b.states;

function mayStore(t: Tracked, stores: Stores, absent: ReadonlySet<string>, dot: string): boolean {
  if (t.path === undefined) return false;
  const holders = t.path.split('.');
  const field = holders.pop()!;
  return (
    absent.has(dot + field) ||
    stores.names.has(t.root!.name) ||
    holders.some((h) => stores.names.has(h))
  );
}

const mayClear = (t: Tracked, stores: Stores): boolean =>
  t.path === undefined
    ? !t.isConst && stores.cleared.has(t.name)
    : mayStore(t, stores, stores.absent, '');

const mayEmpty = (t: Tracked, stores: Stores): boolean =>
  t.path === undefined ? stores.emptied.has(t.name) : mayStore(t, stores, stores.emptied, '.');

export function afterStores<N extends Narrowing>(
  s: ReadonlyMap<Tracked, N>,
  stores: () => Stores,
  by: Node | undefined,
): ReadonlyMap<Tracked, N> {
  let out: Map<Tracked, N> | undefined;
  for (const [t, n] of s) {
    if (n === 'absent' || (isStale(n) && (by === undefined || clearingOf(n) !== undefined)))
      continue;
    if (!mayClear(t, stores())) continue;
    const isEmptied = by !== undefined && clearingOf(n) === undefined && mayEmpty(t, stores());
    if (isStale(n) && !isEmptied) continue;
    const marked = isEmptied ? { clearing: { of: t, by, isCopied: false } } : {};
    out ??= new Map(s);
    out.set(t, { ...(n as object), stale: true, ...marked } as N);
  }
  return out ?? s;
}
