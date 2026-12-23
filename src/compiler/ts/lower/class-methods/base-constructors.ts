import type { CollectedStruct } from '../../struct-model.js';
import { isFieldFunction } from '../../structs/field-function.js';
import { effectiveCtor } from './constructor-owner.js';
import { constructorReach, type ClassChain, type ConstructorReach } from './constructor-reach.js';
import { ancestorsOf } from './super-refs.js';

export interface BaseConstructors {
  readonly chain: ClassChain;
  readonly specialized: ReadonlySet<string>;
  readonly reachOf: (level: number) => ConstructorReach;
  readonly runsOnTarget: (level: number) => boolean;
}

export function baseConstructorsOf(
  target: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
): BaseConstructors {
  const chain = [target, ...ancestorsOf(target.decl.name, byName)];
  const reaches = new Map<number, ConstructorReach>();
  const reachOf = (level: number): ConstructorReach => {
    const above = (): ReadonlySet<string> =>
      level + 1 < chain.length ? reachOf(level + 1).assigned : new Set();
    const known = reaches.get(level) ?? constructorReach(chain, level, above());
    reaches.set(level, known);
    return known;
  };
  const runsOverride = (base: number): boolean =>
    chain
      .slice(base)
      .some((_, i) =>
        reachOf(base + i).members.some((m) => m.depth < base && !isFieldFunction(m.node)),
      );
  const specialized = new Set<string>();
  let last = chain.length - 1;
  for (let owner = effectiveCtor(target, byName)?.owner; owner !== undefined;) {
    const base = baseConstructedBy(owner, byName);
    if (base === undefined) break;
    const level = chain.indexOf(base);
    if (level < 0 || !runsOverride(level)) {
      last = chain.indexOf(owner);
      break;
    }
    specialized.add(base.decl.name);
    owner = effectiveCtor(base, byName)?.owner;
  }
  return { chain, specialized, reachOf, runsOnTarget: (level) => level <= last };
}

export function baseConstructedBy(
  owner: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
): CollectedStruct | undefined {
  for (const name of owner.bases ?? []) {
    const base = byName.get(name);
    if (base !== undefined && effectiveCtor(base, byName) !== undefined) return base;
  }
  return undefined;
}
