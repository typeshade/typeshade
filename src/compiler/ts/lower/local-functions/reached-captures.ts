import ts from 'typescript';
import { closureUse, thisOwnerOf } from '../closures.js';
import { declaresFunction, localFunctionOf } from './model.js';

export function reachedCaptures(decl: ts.Node): ts.Node[] {
  const out: ts.Node[] = [];
  const seen = new Set<ts.Node>();
  const take = (at: ts.Node): void => {
    if (seen.has(at)) return;
    seen.add(at);
    const fn =
      ts.isFunctionDeclaration(at) || ts.isVariableDeclaration(at)
        ? localFunctionOf(at)
        : undefined;
    if (fn === undefined) return;
    const use = closureUse(fn, declaresFunction);
    const owner = use.usesThis ? thisOwnerOf(fn) : undefined;
    if (owner !== undefined && !out.includes(owner)) out.push(owner);
    for (const c of use.captures) if (!out.includes(c.decl)) out.push(c.decl);
    for (const g of use.calls) take(g);
  };
  take(decl);
  return out;
}
