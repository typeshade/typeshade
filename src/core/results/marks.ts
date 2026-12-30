import type { Expr, FuncDecl, ModuleDecl, ShaderType, SourceSpan, Stmt } from '../ir/index.js';
import { mapChildren, mapStmtExpr, eachStmtExpr } from '../ir/visit.js';
import { sourceSpanOf } from '../ir/span.js';

export const REACHED = 'results:at';
export const ENTERED = 'results:mark';
export const DISCARDED = 'results:discard';

export interface Mark {
  readonly fn: string;
  readonly span: SourceSpan | undefined;
}

export interface Marked {
  readonly module: ModuleDecl;
  readonly marks: readonly Mark[];
}

const U32: ShaderType = { kind: 'scalar', scalar: 'u32' };

const call = (fn: string, type: ShaderType, args: readonly Expr[]): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});

function leaves(s: Stmt): boolean {
  if (s.s === 'return' || s.s === 'discard' || s.s === 'break' || s.s === 'continue') return true;
  let found = false;
  eachStmtExpr(
    s,
    () => {},
    (inner) => {
      found ||= leaves(inner);
    },
  );
  return found;
}

export function markBranches(m: ModuleDecl, isWrittenSelect: (e: Expr) => boolean): Marked {
  const marks: Mark[] = [];
  const funcs = m.funcs.map((f): FuncDecl => {
    const id = (span: SourceSpan | undefined): Expr => ({
      op: 'lit',
      type: U32,
      value: marks.push({ fn: f.name, span }) - 1,
    });
    const reached = (value: Expr, span: SourceSpan | undefined): Expr =>
      call(REACHED, value.type, [id(span), value]);
    const expression = (e: Expr, span: SourceSpan | undefined): Expr => {
      const next = mapChildren(e, (child) => expression(child, span));
      if (next.op === 'select' && next.cond.type.kind !== 'vec' && !isWrittenSelect(e))
        return {
          ...next,
          ifTrue: reached(next.ifTrue, span),
          ifFalse: reached(next.ifFalse, span),
        };
      if (next.op === 'logical') return { ...next, b: reached(next.b, span) };
      if (next.op === 'matchExpr')
        return {
          ...next,
          cases: next.cases.map(([n, value]) => [n, reached(value, span)] as const),
          default: reached(next.default, span),
        };
      return next;
    };
    const entered = (span: SourceSpan | undefined): Stmt => ({
      s: 'call',
      expr: call(ENTERED, U32, [id(span)]),
    });
    const branch = (body: readonly Stmt[], owner: SourceSpan | undefined): Stmt[] => [
      entered(body.map(sourceSpanOf).find((s) => s !== undefined) ?? owner),
      ...block(body),
    ];
    const statement = (s: Stmt): Stmt[] => {
      const span = sourceSpanOf(s);
      const rewritten = mapStmtExpr(
        s,
        (e) => expression(e, span),
        (inner) => inner,
      );
      switch (rewritten.s) {
        case 'if':
          return [
            {
              ...rewritten,
              arms: rewritten.arms.map((a) => ({ cond: a.cond, body: branch(a.body, span) })),
              elseBody: rewritten.elseBody && branch(rewritten.elseBody, span),
            },
          ];
        case 'for':
          return [{ ...rewritten, body: branch(rewritten.body, span) }];
        case 'switch':
          return [
            {
              ...rewritten,
              cases: rewritten.cases.map((c) => ({ values: c.values, body: branch(c.body, span) })),
              defaultBody: rewritten.defaultBody && branch(rewritten.defaultBody, span),
            },
          ];
        case 'discard':
          return [{ s: 'call', expr: call(DISCARDED, U32, []) }, rewritten];
        default:
          return [rewritten];
      }
    };
    const block = (body: readonly Stmt[]): Stmt[] =>
      body.flatMap((s, i) => {
        const out = statement(s);
        const rest = body[i + 1];
        if (rest !== undefined && (s.s === 'if' || s.s === 'switch' || s.s === 'for') && leaves(s))
          out.push(entered(sourceSpanOf(rest)));
        return out;
      });
    return { ...f, body: block(f.body) };
  });
  return { module: { ...m, funcs }, marks };
}
