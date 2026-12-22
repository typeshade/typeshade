import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';

interface Mention {
  readonly at: number;
  readonly loop: number;
  readonly isWhole: boolean;
}

export function movesOnce(f: FuncDecl, name: string): boolean {
  const mentions: Mention[] = [];
  const declared: number[] = [];
  let at = 0;
  const visit = (e: Expr, loop: number, isWhole: boolean): void => {
    if ((e.op === 'varref' || e.op === 'param') && e.name === name)
      mentions.push({ at, loop, isWhole });
    const isPart = e.op === 'member' || e.op === 'index';
    mapChildren(e, (c) => {
      visit(c, loop, !(isPart && c === e.base));
      return c;
    });
  };
  const walk = (s: Stmt, loop: number): void => {
    at += 1;
    if ((s.s === 'let' || s.s === 'var') && s.name === name) declared.push(loop);
    const inner = s.s === 'for' ? at : loop;
    eachStmtExpr(
      s,
      (e) => visit(e, inner, true),
      (b) => walk(b, inner),
    );
  };
  for (const s of f.body) walk(s, 0);
  const whole = mentions.filter((m) => m.isWhole);
  const [move] = whole;
  if (move === undefined || whole.length !== 1 || declared.length !== 1) return false;
  return move.loop === declared[0] && mentions.every((m) => m === move || m.at < move.at);
}
