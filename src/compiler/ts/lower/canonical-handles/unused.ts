import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { mapBlock } from '../../../../core/passes/kernel-lower-ir/walk.js';
import { cellOwnerName } from '../../function-values/cells/index-names.js';
import { placeOf } from './resolve.js';

interface Gift {
  readonly to: string;
  readonly value: Expr | undefined;
}

function giftOf(s: Stmt, isHolder: (name: string) => boolean): Gift | undefined {
  if (s.s === 'let' && isHolder(s.name)) return { to: s.name, value: s.expr };
  if (s.s === 'var' && isHolder(s.name)) return { to: s.name, value: s.init };
  if (s.s !== 'assign') return undefined;
  const { root } = placeOf(s.target);
  return root.op === 'varref' && isHolder(root.name) ? { to: root.name, value: s.expr } : undefined;
}

export function withoutUnusedHolders(
  body: readonly Stmt[],
  isHolder: (name: string) => boolean,
  isQuiet: (e: Expr) => boolean,
): Stmt[] {
  const used = new Set<string>();
  const usedBy = new Map<string, string[]>();
  const readBy = (e: Expr, to: string | undefined): void =>
    eachExpr(e, (x) => {
      const holder = x.op === 'varref' ? cellOwnerName(x.name) : '';
      if (!isHolder(holder)) return;
      if (to === undefined) used.add(holder);
      else if (usedBy.has(to)) usedBy.get(to)!.push(holder);
      else usedBy.set(to, [holder]);
    });
  const keepHeader = (s: Stmt): void => {
    const gift = giftOf(s, isHolder);
    if (gift !== undefined) used.add(gift.to);
  };
  const visit = (s: Stmt): void => {
    const gift = giftOf(s, isHolder);
    if (gift?.value !== undefined && !isQuiet(gift.value)) used.add(gift.to);
    if (s.s === 'assign' && gift !== undefined && !isQuiet(s.target)) used.add(gift.to);
    if (s.s === 'for') [s.init, s.update].forEach(keepHeader);
    const isTarget = (e: Expr): boolean => s.s === 'assign' && gift !== undefined && e === s.target;
    eachStmtExpr(s, (e) => (isTarget(e) ? undefined : readBy(e, gift?.to)), visit);
  };
  body.forEach(visit);
  for (const name of used) for (const read of usedBy.get(name) ?? []) used.add(read);
  return mapBlock(body, (s) => {
    const gift = giftOf(s, isHolder);
    return gift === undefined || used.has(gift.to) ? undefined : [];
  });
}
