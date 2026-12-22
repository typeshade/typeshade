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
const LARGEST_START = 2147483647;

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
    eachWrittenArgument(s, params, (a) => {
      if (isName(a) && a.type.kind !== 'array') wrote(a.name);
    });
  });
  return counts;
}

const isBuilt = (e: Expr | undefined): boolean => {
  if (e === undefined || (e.type.kind !== 'array' && e.type.kind !== 'struct')) return true;
  return e.op === 'construct' && e.args.every(isBuilt);
};

function eachWrittenArgument(s: Stmt, params: Params, wrote: (arg: Expr) => void): void {
  exprsOf(s, (e) =>
    eachExpr(e, (x) => {
      if (x.op !== 'call') return;
      const callee = params.get(x.fn);
      x.args.forEach((a, i) => {
        if (callee?.[i]?.mode === 'inout') wrote(a);
      });
    }),
  );
}

function builtNames(
  body: readonly Stmt[],
  inherited: ReadonlySet<string>,
  params: Params,
): Set<string> {
  const declared = new Set<string>();
  const copied = new Set(inherited);
  const copy = (into: string | undefined): void => {
    if (into !== undefined) copied.add(into);
  };
  walk(body, (s) => {
    eachWrittenArgument(s, params, (a) => copy(rootName(a)));
    if (s.s === 'let' || s.s === 'var') {
      declared.add(s.name);
      if (!isBuilt(s.s === 'let' ? s.expr : s.init)) copied.add(s.name);
    }
    if (s.s !== 'assign' || isBuilt(s.expr)) return;
    copy(rootName(s.target));
  });
  return new Set([...declared].filter((name) => !copied.has(name)));
}

export class LoopRange {
  private readonly counters = new Map<string, Bound>();
  private readonly lengths = new Map<string, string>();
  private readonly writes: ReadonlyMap<string, number>;
  private readonly built: ReadonlySet<string>;

  constructor(
    f: Pick<FuncDecl, 'body' | 'params'>,
    moduleNames: Iterable<string>,
    private readonly params: Params,
  ) {
    const inherited = new Set([...moduleNames, ...f.params.map((p) => p.name)]);
    this.writes = writeCounts(f.body, params);
    this.built = builtNames(f.body, inherited, params);
    walk(f.body, (s) => {
      if (s.s !== 'let' || this.writes.get(s.name) !== 1 || inherited.has(s.name)) return;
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
    const hostSized = e.base.type.kind === 'array' && !this.hasWholeLists(e.base);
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

  private hasWholeLists(list: Expr): boolean {
    if (list.op === 'member' || list.op === 'index') return this.hasWholeLists(list.base);
    return list.op === 'constref' || (isName(list) && this.built.has(list.name));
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
    if (count !== undefined) return count >= 0 ? { count } : undefined;
    const v = transparent(e);
    const list = isName(v) ? this.lengths.get(v.name) : this.lengthRead(v);
    return list === undefined ? undefined : { list };
  }

  private counterOf(loop: ForStmt): { readonly name: string; readonly bound: Bound } | undefined {
    const { init, cond, update, body } = loop;
    if (init.s !== 'var' && init.s !== 'let') return undefined;
    const start = init.s === 'var' ? init.init : init.expr;
    if (start === undefined || !(isU32(start) || startsInRange(literal(start)))) return undefined;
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

const startsInRange = (n: number | undefined): boolean =>
  n !== undefined && n >= 0 && n <= LARGEST_START;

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
