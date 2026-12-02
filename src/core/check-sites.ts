import type { FuncDecl, Stmt } from './ir/index.js';
import { eachStmtExpr } from './ir/visit.js';

export interface CheckSite {
  readonly site: number;
  readonly file: string;
  readonly line: number;
  readonly operation: string;
}

export function collectCheckSites(funcs: readonly FuncDecl[]): readonly CheckSite[] {
  const found = new Map<number, CheckSite>();
  const scan = (s: Stmt): void => {
    if (s.s === 'check' && s.span !== undefined)
      found.set(s.site, {
        site: s.site,
        file: s.span.file,
        line: s.span.line + 1,
        operation: s.detail === undefined ? 'check' : `as ${s.detail.expected}`,
      });
    eachStmtExpr(s, () => {}, scan);
  };
  for (const f of funcs) for (const s of f.body) scan(s);
  return [...found.values()].sort((a, b) => a.site - b.site);
}
