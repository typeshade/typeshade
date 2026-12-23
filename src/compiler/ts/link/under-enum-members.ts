import type { Node } from 'typescript/ast';
import { isEnumDeclaration } from 'typescript/ast/is';
import { enumMemberNamed } from '../lower/closures.js';
import { nameKey } from './emitted-names.js';
import type { UseTable } from './uses.js';

function memberOverName(site: Node, name: string): boolean {
  let at: Node | undefined = site.parent;
  while (at !== undefined && !isEnumDeclaration(at)) at = at.parent;
  return at !== undefined && enumMemberNamed(at, name) !== undefined;
}

export function namesUnderEnumMembers(usesOf: UseTable['usesOf']): ReadonlySet<string> {
  const under = new Set<string>();
  for (const uses of usesOf.values()) {
    for (const { id, span, unit, name } of uses) {
      const respelled = span !== undefined || id.text !== name;
      if (respelled && memberOverName(id, name)) under.add(nameKey(unit.file, name));
    }
  }
  return under;
}
