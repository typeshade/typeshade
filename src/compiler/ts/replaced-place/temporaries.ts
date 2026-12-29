import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { movedTempOf } from '../sequence/moved.js';

export type Write = Extract<Stmt, { s: 'assign' | 'assignOp' }>;

const PATTERN_SOURCE = /^_list(_\d+)?$/;
const ARGUMENT = /^_arg(_\d+)?$/;

export const sameSpan = (a: SourceSpan | undefined, b: SourceSpan | undefined): boolean =>
  a !== undefined && a.start === b?.start && a.length === b.length;

const covers = (outer: SourceSpan | undefined, inner: SourceSpan | undefined): boolean =>
  outer !== undefined &&
  inner !== undefined &&
  outer.start <= inner.start &&
  outer.start + outer.length >= inner.start + inner.length;

const choosing = (s: Stmt): readonly Expr[] => {
  if (s.s === 'if') return s.arms.map((a) => a.cond);
  return s.s === 'switch' ? [s.scrut] : [];
};

export function eachSpanned(
  body: readonly Stmt[],
  visit: (s: Stmt, span: SourceSpan | undefined, conditions: readonly Expr[]) => void,
): void {
  const step = (s: Stmt, outer: SourceSpan | undefined, outerConditions: readonly Expr[]): void => {
    const span = s.span ?? outer;
    const conditions = sameSpan(span, outer) ? outerConditions : [];
    visit(s, span, conditions);
    const inner = [...conditions, ...choosing(s)];
    eachStmtExpr(
      s,
      () => undefined,
      (child) => step(child, span, inner),
    );
  };
  for (const s of body) step(s, undefined, []);
}

const partOfList = (e: Expr): string | undefined =>
  e.op === 'index' && e.base.op === 'varref' && PATTERN_SOURCE.test(e.base.name)
    ? e.base.name
    : undefined;

function namesIn(e: Expr): ReadonlySet<string> {
  const names = new Set<string>();
  eachExpr(e, (x) => {
    if (x.op === 'varref') names.add(x.name);
  });
  return names;
}

interface Pattern {
  readonly span: SourceSpan | undefined;
  readonly targets: Expr[];
}

interface Stored {
  readonly span: SourceSpan | undefined;
  readonly values: Expr[];
}

export class Temporaries {
  private readonly byName = new Map<string, Stored>();
  private readonly patterns = new Map<string, Pattern>();
  private readonly moved = new Map<string, Stmt[]>();
  private readonly dropped: Stored[];

  constructor(body: readonly Stmt[]) {
    const read = new Set<string>();
    eachSpanned(body, (s, span, conditions) => {
      const into = movedTempOf(s);
      if (into !== undefined) this.moved.set(into, [...(this.moved.get(into) ?? []), s]);
      eachStmtExpr(
        s,
        (e) => namesIn(e).forEach((name) => read.add(name)),
        () => undefined,
      );
      if (s.s === 'let') {
        this.store(s.name, span, [s.expr]);
        if (PATTERN_SOURCE.test(s.name)) this.patterns.set(s.name, { span, targets: [] });
      } else if (s.s === 'var') this.store(s.name, span, s.init === undefined ? [] : [s.init]);
      else if (s.s === 'assign' && s.target.op === 'varref')
        this.store(s.target.name, span, [...conditions, s.expr]);
      if (s.s === 'assign') this.patternOf(s.expr, span)?.targets.push(s.target);
    });
    this.dropped = [...this.byName]
      .filter(([name]) => ARGUMENT.test(name) && !read.has(name))
      .map(([, stored]) => stored);
  }

  statementsBehind(values: readonly Expr[]): Stmt[] {
    const found: Stmt[] = [];
    const seen = new Set<string>();
    const follow = (e: Expr): void =>
      namesIn(e).forEach((name) => {
        if (seen.has(name)) return;
        seen.add(name);
        for (const s of this.moved.get(name) ?? []) {
          found.push(s);
          eachStmtExpr(s, follow);
        }
      });
    values.forEach(follow);
    return found;
  }

  movedAheadOf(s: Write, span: SourceSpan | undefined): Expr[] {
    const pattern = this.patternOf(s.expr, span);
    if (pattern === undefined) return [];
    const later = pattern.targets.slice(pattern.targets.indexOf(s.target) + 1);
    return later.flatMap((target) => this.behind(target, pattern.span).slice(1));
  }

  valuesOf(s: Write, span: SourceSpan | undefined): Expr[] {
    const values = this.behind(s.expr, this.statementOf(s, span), namesIn(s.target));
    return this.patternOf(s.expr, span) === undefined
      ? [...values, ...this.droppedArguments(span)]
      : values;
  }

  indexValuesOf(s: Write, index: Expr, span: SourceSpan | undefined): Expr[] {
    return this.behind(index, this.statementOf(s, span));
  }

  private droppedArguments(span: SourceSpan | undefined): Expr[] {
    return this.dropped
      .filter((stored) => sameSpan(stored.span, span))
      .flatMap((stored) => stored.values.flatMap((value) => this.behind(value, span)));
  }

  private statementOf(s: Write, span: SourceSpan | undefined): SourceSpan | undefined {
    return this.patternOf(s.expr, span)?.span ?? span;
  }

  private patternOf(written: Expr, span: SourceSpan | undefined): Pattern | undefined {
    const pattern = this.patterns.get(partOfList(written) ?? '');
    return covers(pattern?.span, span) ? pattern : undefined;
  }

  private behind(
    e: Expr,
    span: SourceSpan | undefined,
    except: ReadonlySet<string> = new Set(),
  ): Expr[] {
    const found = [e];
    const seen = new Set(except);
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
