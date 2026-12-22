export interface Tracked {
  readonly name: string;
}

export type State = ReadonlySet<Tracked> | null;

export interface Target {
  readonly label: string | undefined;
  readonly loop: boolean;
  readonly breaks: State[];
  readonly continues: State[];
}

export const join = (a: State, b: State): State => {
  if (a === null) return b;
  if (b === null) return a;
  const out = new Set<Tracked>();
  for (const t of a) if (b.has(t)) out.add(t);
  return out;
};

export const joinAll = (states: readonly State[]): State =>
  states.reduce<State>((acc, s) => join(acc, s), null);

export const add = (s: State, t: Tracked): State => {
  if (s === null) return s;
  const out = new Set(s);
  out.add(t);
  return out;
};
