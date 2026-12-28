import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import {
  inlinedScopeOf,
  inScope,
  scopedNamesOf,
  type InlinedScope,
  type ScopedName,
} from '../../../core/ir/scoped-names.js';
import { sourceSpanOf, type SourceSpan } from '../../../core/ir/span.js';

type Move = (ir: string) => string | undefined;

export interface Inlining {
  readonly frame: SourceSpan | undefined;
  readonly scopes: InlinedScope[];
}

export class InlinedCallee {
  private readonly moved: Move;
  private readonly grafts = new Map<InlinedScope, InlinedScope>();

  constructor(
    private readonly inlining: Inlining,
    private readonly fn: FuncDecl,
    arguments_: ReadonlyMap<string, Expr>,
    locals: ReadonlyMap<string, string>,
  ) {
    const params = new Set(fn.params.map((p) => p.name));
    this.moved = (ir) => {
      const local = locals.get(ir);
      if (local !== undefined) return local;
      if (!params.has(ir)) return ir;
      const argument = arguments_.get(ir);
      return argument?.op === 'varref' || argument?.op === 'param' ? argument.name : undefined;
    };
  }

  scope(
    parent: InlinedScope | undefined,
    site: SourceSpan | undefined,
    passed: readonly string[],
  ): InlinedScope | undefined {
    const span = sourceSpanOf(this.fn);
    if (span === undefined || site === undefined) return parent;
    const params = new Set(this.fn.params.map((p) => p.name));
    const names: ScopedName[] = [];
    const around: ScopedName[] = [];
    for (const n of scopedNamesOf(this.fn) ?? []) {
      const own = within(span, n.span);
      const ir = n.ir === undefined ? undefined : this.moved(n.ir);
      if (own) names.push({ ...n, ir });
      else {
        around.push({ ...n, ir: undefined });
        if (n.ir !== undefined && params.has(n.ir) && ir !== undefined) names.push({ ...n, ir });
      }
    }
    return this.made(span, site, parent, {
      names,
      around,
      passed: [...passed],
    });
  }

  tag(stmt: Stmt, current: InlinedScope | undefined): Stmt {
    const own = inlinedScopeOf(stmt);
    return inScope(stmt, own === undefined ? current : this.graft(own, current));
  }

  private graft(inner: InlinedScope, current: InlinedScope | undefined): InlinedScope {
    let made = this.grafts.get(inner);
    if (made === undefined) {
      const parent = inner.parent === undefined ? current : this.graft(inner.parent, current);
      const names = inner.names.map((n) => ({
        ...n,
        ir: n.ir === undefined ? undefined : this.moved(n.ir),
      }));
      const passed = inner.passed.map((ir) => this.moved(ir) ?? ir);
      made = this.made(inner.span, inner.site.span, parent, {
        names,
        around: inner.around,
        passed,
      });
      this.grafts.set(inner, made);
    }
    return made;
  }

  private made(
    span: SourceSpan,
    site: SourceSpan,
    parent: InlinedScope | undefined,
    held: Pick<InlinedScope, 'names' | 'around' | 'passed'>,
  ): InlinedScope {
    let at = site;
    let outer = parent;
    while (outer !== undefined && !within(outer.span, span)) {
      at = outer.site.span;
      outer = outer.parent;
    }
    const { frame } = this.inlining;
    const seen = outer !== undefined || (frame !== undefined && within(frame, span));
    const made: InlinedScope = {
      span,
      site: { span: site },
      parent,
      lexical: seen ? { scope: outer, site: { span: at } } : undefined,
      ...held,
    };
    this.inlining.scopes.push(made);
    return made;
  }
}

const within = (outer: SourceSpan, inner: SourceSpan): boolean =>
  outer.file === inner.file &&
  outer.start <= inner.start &&
  inner.start + inner.length <= outer.start + outer.length;

export function renameInlined(scopes: readonly InlinedScope[], from: string, to: string): void {
  for (const { names, passed } of scopes) {
    names.forEach((n, i) => {
      if (n.ir === from) names[i] = { ...n, ir: to };
    });
    passed.forEach((ir, i) => {
      if (ir === from) passed[i] = to;
    });
  }
}
