// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { movedTempOf, renameTemps } from './moved.js';

const compared = (node: object): string[] =>
  Object.keys(node).filter((k) => k !== 'span' && k !== 'declRef' && !k.startsWith('__'));

function alike(a: unknown, b: unknown, renamed: Map<string, string>): boolean {
  if (typeof a === 'string' && typeof b === 'string') return (renamed.get(b) ?? b) === a;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null)
    return Object.is(a, b);
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => alike(x, b[i], renamed));
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>];
  if ((left['s'] === 'let' || left['s'] === 'var') && left['s'] === right['s'])
    renamed.set(right['name'] as string, left['name'] as string);
  const keys = compared(left);
  return (
    keys.length === compared(right).length &&
    keys.every((k) =>
      k === 'type' && left[k] !== undefined && right[k] !== undefined
        ? typeKey(left[k] as ShaderType) === typeKey(right[k] as ShaderType)
        : alike(left[k], right[k], renamed),
    )
  );
}

function groupsOf(moved: readonly Stmt[]): Stmt[][] {
  const groups: Stmt[][] = [];
  for (const s of moved) {
    const last = groups.at(-1);
    const temp = movedTempOf(s);
    if (last !== undefined && temp !== undefined && movedTempOf(last[0]!) === temp) last.push(s);
    else groups.push([s]);
  }
  return groups;
}

function renameIn(node: Stmt | Expr, renamed: ReadonlyMap<string, string>): void {
  const temp = (name: string): string | undefined => renamed.get(name);
  const expr = (e: Expr): void =>
    eachExpr(e, (x) => {
      renameTemps(x, temp);
      if (x.op === 'varref') (x as { name: string }).name = temp(x.name) ?? x.name;
    });
  const stmt = (s: Stmt): void => {
    renameTemps(s, temp);
    eachStmtExpr(s, expr, stmt);
  };
  if ('s' in node) stmt(node);
  else expr(node);
}

export function shareMoves(first: readonly Stmt[], again: readonly Stmt[], value: Expr): Stmt[] {
  const [standing, repeated] = [groupsOf(first), groupsOf(again)];
  let renamed = new Map<string, string>();
  let shared = 0;
  for (; shared < Math.min(standing.length, repeated.length); shared++) {
    const names = new Map(renamed);
    if (!alike(standing[shared], repeated[shared], names)) break;
    renamed = names;
  }
  const rest = repeated.slice(shared).flat();
  if (renamed.size > 0) for (const node of [...rest, value]) renameIn(node, renamed);
  return rest;
}
