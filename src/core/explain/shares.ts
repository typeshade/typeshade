import type { FuncDecl } from '../ir/index.js';
import type { Marked } from './origins.js';
import type { Owner, Owners } from './owners.js';
import { readTags, tagged, type Tagged } from './tags.js';

export interface WrittenText {
  readonly text: string;
  readonly length: number;
}

export type Write = (f: FuncDecl) => WrittenText;

export interface Shares extends WrittenText {
  readonly unmarked: number;
  readonly characters: ReadonlyMap<Owner, number>;
}

export function sharesOf(f: FuncDecl, write: Write, owners: Owners): Shares {
  const { text, length } = write(f);
  const writer = owners.ofFunction(f);
  const read = (t: Tagged): ReadonlyMap<Owner, number> | undefined => {
    const { plain, characters } = readTags(write(t.fn).text, t.owners, writer);
    if (plain !== text) return undefined;
    const betweenFunctions = text.length - length;
    return new Map(characters).set(writer, characters.get(writer)! - betweenFunctions);
  };
  const untagged = new Set<Marked>();
  for (;;) {
    const all = tagged(f, owners, (n) => !untagged.has(n));
    const characters = read(all);
    if (characters !== undefined) return { text, length, characters, unmarked: untagged.size };
    const nodes = [...new Set(all.nodes)];
    let keepsTheText = 0;
    let changesIt = nodes.length;
    while (changesIt - keepsTheText > 1) {
      const middle = Math.floor((keepsTheText + changesIt) / 2);
      const some = new Set(nodes.slice(0, middle));
      if (read(tagged(f, owners, (n) => some.has(n))) === undefined) changesIt = middle;
      else keepsTheText = middle;
    }
    untagged.add(nodes[changesIt - 1]!);
  }
}
