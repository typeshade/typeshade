import { levelsOf, whole } from './flow.js';
import { merged, type Names } from './names.js';

const MOST_CONTEXTS = 32;

const stateOf = (names: Names): string =>
  JSON.stringify(
    [...names].filter(([, flow]) => whole(flow) !== 'none').sort(([a], [b]) => (a < b ? -1 : 1)),
  );

export interface Context {
  readonly key: string;
  readonly names: Names;
}

export class Contexts {
  private readonly own = new Map<string, Set<string>>();
  private readonly shared = new Map<string, Names>();

  constructor(private readonly onGrowth: () => void) {}

  of(fn: string, names: Names): Context {
    const key = `${fn}${stateOf(names)}`;
    const own = this.own.get(fn) ?? new Set<string>();
    this.own.set(fn, own);
    if (own.has(key) || own.size < MOST_CONTEXTS) {
      own.add(key);
      return { key, names };
    }
    const before = this.shared.get(fn) ?? new Map();
    const all = merged([before, names]) ?? names;
    if (levelsOf([...before]) !== levelsOf([...all])) this.onGrowth();
    this.shared.set(fn, all);
    return { key: fn, names: all };
  }
}
