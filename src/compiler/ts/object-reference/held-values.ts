import type { Node, SourceFile } from 'typescript/ast';
import { fileRunTable, nodeRunTable } from '../source-file/run-state.js';

interface Holder<T> {
  held: ReadonlySet<T>;
  readonly read: () => readonly T[];
  readonly readBy: Set<Holder<T>>;
  waits: boolean;
}

interface Holders<T> {
  readonly byKey: Map<Node | string, Holder<T>>;
  readonly unread: Holder<T>[];
  readonly again: Holder<T>[];
  reading: Holder<T> | undefined;
}

export interface HeldValues<T> {
  of(sourceFile: SourceFile, key: Node | string, read: () => readonly T[]): readonly T[];
  once<K extends Node>(read: (key: K) => readonly T[]): (key: K) => readonly T[];
}

export function heldValues<T>(): HeldValues<T> {
  const files = fileRunTable<Holders<T>>();
  const holdersOf = (sourceFile: SourceFile): Holders<T> => {
    let holders = files.get(sourceFile);
    if (holders === undefined)
      files.set(
        sourceFile,
        (holders = { byKey: new Map(), unread: [], again: [], reading: undefined }),
      );
    return holders;
  };
  return {
    of(sourceFile, key, read) {
      const holders = holdersOf(sourceFile);
      let holder = holders.byKey.get(key);
      if (holder === undefined) {
        holders.byKey.set(
          key,
          (holder = { held: new Set(), read, readBy: new Set(), waits: true }),
        );
        holders.unread.push(holder);
      }
      if (holders.reading !== undefined) holder.readBy.add(holders.reading);
      else settle(holders);
      return [...holder.held];
    },
    once(read) {
      const known = nodeRunTable<Node, readonly T[]>();
      return (key) => {
        const answer = known.get(key);
        if (answer !== undefined) return answer;
        const now = read(key);
        if (holdersOf(key.getSourceFile()).reading === undefined) known.set(key, now);
        return now;
      };
    },
  };
}

function settle<T>(holders: Holders<T>): void {
  for (;;) {
    const holder = holders.unread.pop() ?? holders.again.pop();
    if (holder === undefined) return;
    holder.waits = false;
    holders.reading = holder;
    try {
      const held = new Set([...holder.held, ...holder.read()]);
      if (held.size === holder.held.size) continue;
      holder.held = held;
    } finally {
      holders.reading = undefined;
    }
    for (const reader of holder.readBy) {
      if (reader.waits) continue;
      reader.waits = true;
      holders.again.push(reader);
    }
  }
}
