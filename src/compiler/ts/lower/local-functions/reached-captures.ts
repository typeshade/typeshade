import type { Node } from 'typescript/ast';
import { isFunctionDeclaration, isVariableDeclaration } from 'typescript/ast/is';
import { closureUse } from '../closures.js';
import { declaresFunction, localFunctionOf } from './model.js';

export function reachedCaptures(decl: Node): Node[] {
  const out: Node[] = [];
  const seen = new Set<Node>();
  const take = (at: Node): void => {
    if (seen.has(at)) return;
    seen.add(at);
    const fn =
      isFunctionDeclaration(at) || isVariableDeclaration(at) ? localFunctionOf(at) : undefined;
    if (fn === undefined) return;
    const use = closureUse(fn, declaresFunction);
    for (const c of use.captures) if (!out.includes(c.decl)) out.push(c.decl);
    for (const g of use.calls) take(g);
  };
  take(decl);
  return out;
}
