// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import { fileRunTable } from '../../source-file/run-state.js';
import { functionValueMembers } from '../state.js';
import type { Origin } from './origin.js';

export type Identity = number;

export interface WrittenFunctions {
  readonly ids: ReadonlySet<Identity>;
  readonly unknown: boolean;
}

interface Tables {
  readonly members: Map<string, Origin | undefined>;
  readonly ids: Map<unknown, Identity>;
  readonly origins: Origin[];
}

const tables = fileRunTable<Tables>();

function tablesOf(sourceFile: SourceFile): Tables {
  const have = tables.get(sourceFile) ?? {
    members: new Map(),
    ids: new Map(),
    origins: [],
  };
  tables.set(sourceFile, have);
  return have;
}

const memberKey = (structName: string, name: string): string => `${structName} ${name}`;

export function noteMember(
  sourceFile: SourceFile,
  structName: string,
  name: string,
  origin: Origin | undefined,
): void {
  tablesOf(sourceFile).members.set(memberKey(structName, name), origin);
}

export function memberOrigin(
  sourceFile: SourceFile,
  structName: string,
  name: string,
): Origin | undefined {
  return tablesOf(sourceFile).members.get(memberKey(structName, name));
}

export function identityOf(sourceFile: SourceFile, origin: Origin): Identity {
  const { ids, origins } = tablesOf(sourceFile);
  const key = origin.kind === 'method' ? `method ${origin.name}` : origin;
  const stable = origin.kind === 'written' ? origin.node : key;
  const had = ids.get(stable);
  if (had !== undefined) return had;
  const id = origins.push(origin) - 1;
  ids.set(stable, id);
  return id;
}

export const originNumbered = (sourceFile: SourceFile, id: Identity): Origin =>
  tablesOf(sourceFile).origins[id]!;

export function mayHold(
  sourceFile: SourceFile,
  structName: string,
  seen: Set<string> = new Set(),
): WrittenFunctions {
  const ids = new Set<Identity>();
  let unknown = false;
  if (seen.has(structName)) return { ids, unknown };
  seen.add(structName);
  for (const name of functionValueMembers(sourceFile, structName)) {
    const origin = memberOrigin(sourceFile, structName, name);
    if (origin === undefined) unknown = true;
    else if (origin.kind !== 'held') ids.add(identityOf(sourceFile, origin));
    else {
      const held = mayHold(sourceFile, origin.from, seen);
      for (const id of held.ids) ids.add(id);
      unknown ||= held.unknown;
    }
  }
  return { ids, unknown };
}
