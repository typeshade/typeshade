import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';

const PATTERN_SOURCE = /^_list(_\d+)?$/;

export const sameSpan = (a: SourceSpan | undefined, b: SourceSpan | undefined): boolean =>
  a !== undefined && a.start === b?.start && a.length === b.length;

const covers = (outer: SourceSpan | undefined, inner: SourceSpan | undefined): boolean =>
  outer !== undefined &&
  inner !== undefined &&
  outer.start <= inner.start &&
  outer.start + outer.length >= inner.start + inner.length;

export function eachSpanned(
  body: readonly Stmt[],
  visit: (s: Stmt, span: SourceSpan | undefined, conditions: readonly Expr[]) => void,
): void {
  const step = (s: Stmt, outer: SourceSpan | undefined, outerConditions: readonly Expr[]): void => {
    const span = s.span ?? outer;
    const conditions = sameSpan(span, outer) ? outerConditions : [];
    visit(s, span, conditions);
    const inner = s.s === 'if' ? [...conditions, ...s.arms.map((a) => a.cond)] : conditions;
    eachStmtExpr(
      s,
      () => undefined,
      (child) => step(child, span, inner),
    );
  };
  for (const s of body) step(s, undefined, []);
}

interface Stored {
  readonly span: SourceSpan | undefined;
  readonly values: Expr[];
}

export class Temporaries {
  private readonly byName = new Map<string, Stored>();

  constructor(body: readonly Stmt[]) {
    eachSpanned(body, (s, span, conditions) => {
      if (s.s === 'let') this.store(s.name, span, [s.expr]);
      else if (s.s === 'var') this.store(s.name, span, s.init === undefined ? [] : [s.init]);
      else if (s.s === 'assign' && s.target.op === 'varref')
        this.store(s.target.name, span, [...conditions, s.expr]);
    });
  }

  statementOf(written: Expr, span: SourceSpan | undefined): SourceSpan | undefined {
    const source = written.op === 'index' && written.base.op === 'varref' ? written.base.name : '';
    const pattern = PATTERN_SOURCE.test(source) ? this.byName.get(source)?.span : undefined;
    return covers(pattern, span) ? pattern : span;
  }

  behind(e: Expr, span: SourceSpan | undefined): Expr[] {
    const found = [e];
    const seen = new Set<string>();
    for (const value of found)
      eachExpr(value, (x) => {
        if (x.op !== 'varref' || seen.has(x.name) || PATTERN_SOURCE.test(x.name)) return;
        seen.add(x.name);
        const stored = this.byName.get(x.name);
        if (stored !== undefined && sameSpan(stored.span, span)) found.push(...stored.values);
      });
    return found;
  }

  private store(name: string, span: SourceSpan | undefined, values: readonly Expr[]): void {
    const known = this.byName.get(name);
    if (known === undefined) this.byName.set(name, { span, values: [...values] });
    else if (sameSpan(known.span, span)) known.values.push(...values);
  }
}
