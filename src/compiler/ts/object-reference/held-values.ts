import type { Node, SourceFile } from 'typescript/ast';
import { fileRunTable } from '../source-file/run-state.js';

interface Holder<T> {
  held: readonly T[];
  settled: boolean;
  readonly read: () => readonly T[];
}

interface Holders<T> {
  readonly byKey: Map<Node | string, Holder<T>>;
  settling: boolean;
}

export type HeldValues<T> = (
  sourceFile: SourceFile,
  key: Node | string,
  read: () => readonly T[],
) => readonly T[];

export function heldValues<T>(): HeldValues<T> {
  const files = fileRunTable<Holders<T>>();
  return (sourceFile, key, read) => {
    const holders = files.get(sourceFile) ?? { byKey: new Map(), settling: false };
    files.set(sourceFile, holders);
    if (!holders.byKey.has(key)) holders.byKey.set(key, { held: [], settled: false, read });
    const holder = holders.byKey.get(key)!;
    if (!holder.settled && !holders.settling) {
      holders.settling = true;
      settle(holders.byKey);
      holders.settling = false;
    }
    return holder.held;
  };
}

function settle<T>(byKey: ReadonlyMap<Node | string, Holder<T>>): void {
  for (let grew = true; grew;) {
    grew = false;
    for (const holder of byKey.values()) {
      if (holder.settled) continue;
      const count = byKey.size;
      const held = [...new Set(holder.read())];
      if (held.length > holder.held.length || byKey.size > count) grew = true;
      holder.held = held;
    }
  }
  for (const holder of byKey.values()) holder.settled = true;
}
