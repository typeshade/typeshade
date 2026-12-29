// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Identifier } from 'typescript/ast';
import { namespaceMemberName } from '../../namespaces.js';
import type { ApartMembers } from './apart-members.js';

export interface FreshNames {
  isFree(id: Identifier, candidate: string): boolean;
  take(id: Identifier, name: string): void;
}

const builds = (holder: string, name: string): boolean =>
  name === holder || name.startsWith(namespaceMemberName(holder, ''));

export function createFreshNames(
  apart: readonly ApartMembers[],
  written: ReadonlySet<string>,
): FreshNames {
  const prefixOf = new Map(apart.flatMap((a) => a.members.map((m) => [m.name, m.prefix] as const)));
  const held = new Set([...written, ...apart.flatMap((a) => [...a.flattened])]);
  const flattened = (id: Identifier, name: string): string | undefined => {
    const prefix = prefixOf.get(id);
    return prefix === undefined ? undefined : namespaceMemberName(prefix, name);
  };
  return {
    isFree(id, candidate) {
      const full = flattened(id, candidate);
      return full === undefined || ![...held].some((name) => builds(full, name));
    },
    take(id, name) {
      const before = flattened(id, id.text);
      const full = flattened(id, name);
      if (before === undefined || full === undefined) return;
      const built = [...held].filter((n) => builds(before, n)).map((n) => n.slice(before.length));
      for (const rest of built) held.add(`${full}${rest}`);
    },
  };
}
