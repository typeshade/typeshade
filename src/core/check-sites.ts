import type { FuncDecl, Stmt } from './ir/index.js';
import {
  STACK_OVERFLOW_OPERATION,
  checkFacts,
  isCheckCall,
  isStackOverflow,
} from './check-message.js';
import { eachExpr, eachStmtExpr } from './ir/visit.js';

export interface CheckSite {
  readonly site: number;
  readonly file: string;
  readonly line: number;
  readonly operation: string;
}

export interface WithChecks {
  readonly errors?: CheckTable;
}

export interface CheckTable {
  readonly group: number;
  readonly binding: number;
  readonly sites: readonly CheckSite[];
}

export interface KernelErrors extends CheckTable {
  readonly entries: readonly string[];
}

export function collectCheckSites(funcs: readonly FuncDecl[]): readonly CheckSite[] {
  const found = new Map<number, CheckSite>();
  const scan = (s: Stmt): void => {
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (!isCheckCall(x)) return;
          const facts = checkFacts(x);
          if (facts.span !== undefined)
            found.set(facts.site, {
              site: facts.site,
              file: facts.span.file,
              line: facts.span.line + 1,
              operation: isStackOverflow(facts) ? STACK_OVERFLOW_OPERATION : `as ${facts.expected}`,
            });
        }),
      scan,
    );
  };
  for (const f of funcs) for (const s of f.body) scan(s);
  return [...found.values()].sort((a, b) => a.site - b.site);
}
