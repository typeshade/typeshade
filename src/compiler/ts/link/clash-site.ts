import type { Identifier, SourceFile } from 'typescript/ast';
import type { ProgramFile, Unit } from './types.js';

export interface ClashSite {
  readonly first: ProgramFile;
  readonly sf: SourceFile;
  readonly at: Identifier;
}

export function clashSite(
  units: readonly Unit[],
  entry: ProgramFile,
  owner: ReadonlyMap<string, ProgramFile>,
  later: ProgramFile,
  id: Identifier,
): ClashSite {
  const first = owner.get(id.text)!;
  const inEntry =
    later === entry || first !== entry
      ? undefined
      : units
          .filter((u) => u.file === entry)
          .flatMap((u) => u.names)
          .find((n) => n.text === id.text);
  return inEntry === undefined
    ? { first, sf: later.sf, at: id }
    : { first, sf: entry.sf, at: inEntry };
}
