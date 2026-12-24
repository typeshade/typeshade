import type { Node } from 'typescript/ast';
import { isPropertyAccessExpression } from 'typescript/ast/is';
import { memberUses } from './accessed-member.js';
import { constructorReach, type ClassChain } from './constructor-reach.js';

export function writesWhileBuilt(chain: ClassChain, level: number, field: string): boolean {
  let found = false;
  const visit = (n: Node): void => {
    found ||=
      isPropertyAccessExpression(n) && n.name.text === field && memberUses(n).includes('set');
    if (!found) n.forEachChild(visit);
  };
  const { members } = constructorReach(chain, level, new Set());
  for (const n of [chain[level]!.members?.ctor, ...members.map((m) => m.node)]) {
    if (n !== undefined) visit(n);
  }
  return found;
}
