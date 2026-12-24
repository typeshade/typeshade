import type { Expression } from 'typescript/ast';
import { isUndefinedLiteral } from '../optional/syntax.js';
import type { Stores } from './clearing.js';

export type Narrowing =
  | 'absent'
  | number
  | { readonly sources: readonly (Expression | null)[]; readonly stale?: boolean };

const STALE = 8;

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
  readonly t: ReadonlyMap<Tracked, number>;
  readonly f: ReadonlyMap<Tracked, number>;
}

export interface Target {
  readonly label: string | undefined;
  readonly loop: boolean;
  readonly breaks: State[];
  readonly continues: State[];
}

export const NO_FACTS: Facts = { t: new Map(), f: new Map() };

export const assigned = (e: Expression, stale: boolean): Narrowing =>
  isUndefinedLiteral(e) ? 'absent' : stale ? { sources: [e], stale } : { sources: [e] };

const same = (a: Narrowing, b: Narrowing): boolean =>
  a === b ||
  (typeof a === 'object' &&
    typeof b === 'object' &&
    a.stale === b.stale &&
    a.sources.length === b.sources.length &&
    a.sources.every((x) => b.sources.includes(x)));

const meet = (a: Narrowing, b: Narrowing): Narrowing | undefined => {
  if (typeof a === 'number' || typeof b === 'number')
    return typeof a === 'number' && typeof b === 'number' ? a | b : undefined;
  if (a === 'absent' || b === 'absent') return a === b ? 'absent' : undefined;
  const sources = [...a.sources];
  for (const x of b.sources) if (!sources.includes(x)) sources.push(x);
  return a.stale === true || b.stale === true ? { sources, stale: true } : { sources };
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

export const apply = (s: State, facts: ReadonlyMap<Tracked, number>): State => {
  if (s === null || facts.size === 0) return s;
  const out = new Map(s);
  for (const [t, n] of facts) {
    const old = out.get(t);
    out.set(t, refined(typeof old === 'number' ? old : undefined, n));
  }
  return out;
};

export const isStale = (n: Narrowing | undefined): boolean =>
  typeof n === 'number' ? (n & STALE) !== 0 : typeof n === 'object' && n.stale === true;

const staleOf = (n: Narrowing): Narrowing =>
  typeof n === 'number' ? n | STALE : n === 'absent' ? n : { sources: n.sources, stale: true };

export const refined = (old: number | undefined, n: number): number =>
  ((old ?? n) & n & ~STALE) | (n & STALE);

export const sameStates = (a: number | undefined, b: number): boolean =>
  a !== undefined && (a & ~STALE) === (b & ~STALE);

function mayClear(t: Tracked, stores: Stores): boolean {
  if (t.path === undefined) return !t.isConst && stores.cleared.has(t.name);
  const holders = t.path.split('.');
  const field = holders.pop()!;
  return (
    stores.absent.has(field) ||
    stores.names.has(t.root!.name) ||
    holders.some((h) => stores.names.has(h))
  );
}

export function afterStores<N extends Narrowing>(
  s: ReadonlyMap<Tracked, N>,
  stores: () => Stores,
): ReadonlyMap<Tracked, N> {
  let out: Map<Tracked, N> | undefined;
  for (const [t, n] of s) {
    if (n === 'absent' || isStale(n) || !mayClear(t, stores())) continue;
    out ??= new Map(s);
    out.set(t, staleOf(n) as N);
  }
  return out ?? s;
}
