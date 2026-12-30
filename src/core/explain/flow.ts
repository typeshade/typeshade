export interface Flow<V> {
  readonly next?: V | undefined;
  readonly break?: V | undefined;
  readonly continue?: V | undefined;
  readonly return?: V | undefined;
  readonly discard?: V | undefined;
}

export interface Arithmetic<V> {
  readonly nothing: V;
  readonly plus: (a: V, b: V) => V;
  readonly oneOf: (a: V, b: V) => V;
}

export interface Repeats<V> {
  readonly allTurns: (turn: V) => V;
  readonly beforeTheLast: (turn: V) => V;
  readonly canBeNone: boolean;
}

const WAYS = ['next', 'break', 'continue', 'return', 'discard'] as const;
type WayOut = (typeof WAYS)[number];

export class Flows<V> {
  readonly pass: Flow<V>;

  constructor(readonly numbers: Arithmetic<V>) {
    this.pass = { next: numbers.nothing };
  }

  oneOf(a: V | undefined, b: V | undefined): V | undefined {
    return a === undefined || b === undefined ? (a ?? b) : this.numbers.oneOf(a, b);
  }

  private each(way: (w: WayOut) => V | undefined): Flow<V> {
    const out: { [W in WayOut]?: V } = {};
    for (const w of WAYS) {
      const v = way(w);
      if (v !== undefined) out[w] = v;
    }
    return out;
  }

  either(a: Flow<V>, b: Flow<V>): Flow<V> {
    return a === b ? a : this.each((w) => this.oneOf(a[w], b[w]));
  }

  then(a: Flow<V>, b: Flow<V>): Flow<V> {
    const { next } = a;
    if (next === undefined || b === this.pass) return a;
    if (a === this.pass) return b;
    return this.each((w) => {
      const after = b[w] === undefined ? undefined : this.numbers.plus(next, b[w]);
      return w === 'next' ? after : this.oneOf(a[w], after);
    });
  }

  joined(f: Flow<V>, ...ways: readonly WayOut[]): Flow<V> {
    if (ways.every((w) => f[w] === undefined)) return f;
    const next = ways.map((w) => f[w]).reduce((a, b) => this.oneOf(a, b), f.next);
    return this.each((w) => (w === 'next' ? next : ways.includes(w) ? undefined : f[w]));
  }

  most(f: Flow<V>): V | undefined {
    return WAYS.map((w) => f[w]).reduce((a, b) => this.oneOf(a, b), undefined);
  }

  mapped<T>(f: Flow<V>, to: (v: V) => T): Flow<T> {
    const out: { [W in WayOut]?: T } = {};
    for (const w of WAYS) if (f[w] !== undefined) out[w] = to(f[w]);
    return out;
  }

  oneTurn(cond: Flow<V>, body: Flow<V>, update: Flow<V>): Flow<V> {
    return this.then(this.joined(this.then(cond, body), 'continue'), update);
  }

  repeat(turn: Flow<V>, last: Flow<V>, repeats: Repeats<V>): Flow<V> {
    const { nothing, plus } = this.numbers;
    const { next } = turn;
    const before = next === undefined ? nothing : repeats.beforeTheLast(next);
    const leaves = (v: V | undefined): V | undefined =>
      v === undefined ? undefined : plus(before, v);
    const all = next === undefined ? nothing : repeats.allTurns(next);
    const canEnd = next !== undefined || repeats.canBeNone;
    const end = canEnd ? this.then({ next: all }, last) : {};
    return {
      next: this.oneOf(end.next, leaves(turn.break)),
      return: leaves(turn.return),
      discard: this.oneOf(end.discard, leaves(turn.discard)),
    };
  }
}
