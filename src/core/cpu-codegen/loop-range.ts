import type { Expr, FuncDecl, Stmt } from '../ir/index.js';
import { isName, transparent } from '../passes/parallel-loop/expression-equality.js';
import { exprsOf, rootName, walk } from '../passes/parallel-loop/statement-walk.js';
import { eachExpr } from '../ir/visit.js';
import { typeExtent } from '../cpu-runtime/element-write.js';

type IndexExpr = Extract<Expr, { op: 'index' }>;
type ForStmt = Extract<Stmt, { s: 'for' }>;
type Params = ReadonlyMap<string, FuncDecl['params']>;
type Bound = { readonly list: string } | { readonly count: number };

const LARGEST_STEP = 65536;

const literal = (e: Expr | undefined): number | undefined => {
  const v = e === undefined ? undefined : transparent(e);
  return v?.op === 'lit' && typeof v.value === 'number' ? v.value : undefined;
};

const isU32 = (e: Expr): boolean => e.type.kind === 'scalar' && e.type.scalar === 'u32';

function writeCounts(body: readonly Stmt[], params: Params): Map<string, number> {
  const counts = new Map<string, number>();
  const wrote = (name: string | undefined): void => {
    if (name !== undefined) counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  walk(body, (s) => {
    if (s.s === 'let' || s.s === 'var') wrote(s.name);
    if ((s.s === 'assign' || s.s === 'assignOp') && isName(s.target)) wrote(s.target.name);
    exprsOf(s, (e) =>
      eachExpr(e, (x) => {
        if (x.op !== 'call') return;
        x.args.forEach((a, i) => {
          const passed = isName(a) && a.type.kind !== 'array' ? a.name : undefined;
          if (params.get(x.fn)?.[i]?.mode === 'inout') wrote(passed);
        });
      }),
    );
  });
  return counts;
}

export class LoopRange {
  private readonly counters = new Map<string, Bound>();
  private readonly lengths = new Map<string, string>();
  private readonly writes: ReadonlyMap<string, number>;

  constructor(
    f: Pick<FuncDecl, 'body'>,
    private readonly bindings: ReadonlySet<string>,
    private readonly params: Params,
  ) {
    this.writes = writeCounts(f.body, params);
    walk(f.body, (s) => {
      if (s.s !== 'let' || this.writes.get(s.name) !== 1) return;
      const list = this.lengthRead(s.expr);
      if (list !== undefined) this.lengths.set(s.name, list);
    });
  }

  within<T>(loop: ForStmt, emitBody: () => T): T {
    const entered = this.counterOf(loop);
    if (entered === undefined) return emitBody();
    const outer = this.counters.get(entered.name);
    this.counters.set(entered.name, entered.bound);
    try {
      return emitBody();
    } finally {
      if (outer === undefined) this.counters.delete(entered.name);
      else this.counters.set(entered.name, outer);
    }
  }

  proves(e: IndexExpr): boolean {
    const extent = typeExtent(e.base.type);
    const root = rootName(e.base);
    const hostSized = e.base.type.kind === 'array' && root !== undefined && this.bindings.has(root);
    const idx = transparent(e.idx);
    const fixed = literal(idx);
    if (fixed !== undefined)
      return (
        extent !== undefined &&
        !hostSized &&
        Number.isInteger(fixed) &&
        fixed >= 0 &&
        fixed < extent
      );
    const below = remainderBound(idx);
    if (below !== undefined && extent !== undefined && !hostSized && below <= extent) return true;
    const bound = isName(idx) ? this.counters.get(idx.name) : undefined;
    if (bound === undefined) return false;
    if ('count' in bound) return extent !== undefined && !hostSized && bound.count <= extent;
    return isName(e.base) && e.base.name === bound.list;
  }

  private lengthRead(e: Expr): string | undefined {
    const v = transparent(e);
    if (v.op !== 'call' || v.fn !== 'arrayLength' || v.declRef !== undefined) return undefined;
    const list = v.args[0];
    if (list === undefined || !isName(list) || typeExtent(list.type) !== undefined)
      return undefined;
    return this.writes.has(list.name) ? undefined : list.name;
  }

  private boundOf(e: Expr): Bound | undefined {
    const count = literal(e);
    if (count !== undefined) return { count };
    const v = transparent(e);
    const list = isName(v) ? this.lengths.get(v.name) : this.lengthRead(v);
    return list === undefined ? undefined : { list };
  }

  private counterOf(loop: ForStmt): { readonly name: string; readonly bound: Bound } | undefined {
    const { init, cond, update, body } = loop;
    if (init.s !== 'var' && init.s !== 'let') return undefined;
    const start = init.s === 'var' ? init.init : init.expr;
    if (start === undefined || !(isU32(start) || (literal(start) ?? -1) >= 0)) return undefined;
    if (cond.op !== 'compare' || cond.cop !== '<') return undefined;
    const counter = cond.a;
    if (!isName(counter) || counter.name !== init.name) return undefined;
    if (!steps(update, init.name) || writeCounts(body, this.params).has(init.name))
      return undefined;
    const bound = this.boundOf(cond.b);
    return bound === undefined ? undefined : { name: init.name, bound };
  }
}

function remainderBound(idx: Expr): number | undefined {
  if (idx.op !== 'binop') return undefined;
  const n = literal(idx.b);
  if (n === undefined || !Number.isInteger(n) || n < 0) return undefined;
  if (idx.bop === '&') return n + 1;
  return idx.bop === '%' && isU32(idx) && n > 0 ? n : undefined;
}

function steps(update: Stmt, name: string): boolean {
  if (update.s !== 'assign' && update.s !== 'assignOp') return false;
  if (!isName(update.target) || update.target.name !== name) return false;
  if (update.s === 'assignOp') return update.bop === '+' && smallStep(literal(update.expr));
  const e = update.expr;
  if (e.op !== 'binop' || e.bop !== '+') return false;
  return isName(e.a) && e.a.name === name && smallStep(literal(e.b));
}

const smallStep = (n: number | undefined): boolean =>
  n !== undefined && Number.isInteger(n) && n > 0 && n <= LARGEST_STEP;
