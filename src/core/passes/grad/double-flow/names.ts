import { joined, type Flow } from './flow.js';

export type Names = Map<string, Flow>;

export const copied = (names: Names | undefined): Names | undefined => names && new Map(names);

export function merged(states: readonly (Names | undefined)[]): Names | undefined {
  const [first, ...others] = states.filter((names) => names !== undefined);
  if (first === undefined) return undefined;
  const all = new Map(first);
  for (const names of others)
    for (const [name, flow] of names) all.set(name, joined(all.get(name) ?? 'none', flow));
  return all;
}
