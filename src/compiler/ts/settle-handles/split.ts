import { voidT } from '../../../core/ir/types.js';
import type { Expr, FuncDecl, ModuleDecl, ModuleVarDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import { mapBlock } from '../../../core/passes/kernel-lower-ir/walk.js';
import { placeOf } from '../lower/canonical-handles/resolve.js';
import { KernelAccess } from '../lower/kernel-access.js';
import { SplitExpressions } from './split-expr.js';
import {
  type ModuleHolders,
  resolvedHolders,
  sameHolders,
  unresolvedHolders,
} from './module-holders.js';
import { SplitPlan } from './split-plan.js';
import { type Names, ValueTypes } from './value-types.js';

const DROPPED: Stmt = { s: 'let', name: '', expr: { op: 'lit', type: { kind: 'void' }, value: 0 } };

function withoutMarks(s: Stmt): Stmt[] | undefined {
  if (s === DROPPED) return [];
  if (s.s !== 'return' || s.expr?.type.kind !== 'void') return undefined;
  const { expr, ...left } = s;
  return [{ s: 'call', expr }, left];
}

class SplitBody {
  private readonly expressions: SplitExpressions;

  constructor(
    private readonly f: FuncDecl,
    private readonly plan: SplitPlan,
    isQuiet: (e: Expr) => boolean,
  ) {
    this.expressions = new SplitExpressions(f, plan, isQuiet);
  }

  rewritten(): FuncDecl {
    const { f, plan } = this;
    const body = mapBlock(
      f.body.map((s) => this.stmt(s)),
      withoutMarks,
    );
    const params = f.params.flatMap((p) => {
      const handles = plan.handleParamsOf(f, p);
      if (handles === undefined) return [p];
      this.keepLostParts(p);
      const type = plan.types.valueOf(p.type);
      const kept = handles.map(({ name, type: handle }) => ({ name, type: handle }));
      return type === undefined ? kept : [...kept, { ...p, type }];
    });
    const ret = plan.isResultSplit(f) ? (plan.types.valueOf(f.ret) ?? voidT) : f.ret;
    return { ...f, params, ret, body };
  }

  private keepLostParts(p: FuncDecl['params'][number]): void {
    const { f, plan } = this;
    for (const { part, name } of plan.handleParamsOf(f, p)!)
      if (plan.partOf(f, { op: 'param', ...p }, part)?.name !== name) plan.keepParamWhole(f, p);
  }

  private stmt(s: Stmt): Stmt {
    switch (s.s) {
      case 'let':
        return this.given(s, this.nameOf(s.name, s.expr), s.expr, (expr) => ({ ...s, expr }));
      case 'var':
        return this.variable(s);
      case 'assign': {
        const { root } = placeOf(s.target);
        if (!this.plan.types.parts.holds(s.target.type))
          return {
            ...s,
            target: this.expressions.place(s.target),
            expr: this.expressions.read(s.expr),
          };
        return this.given(s, root, s.expr, (expr, isSplit) => ({
          ...s,
          target: isSplit ? this.expressions.value(s.target) : this.placeKept(s.target),
          expr,
        }));
      }
      case 'return':
        return this.returned(s);
      case 'call':
        return this.discarded(s);
    }
    return mapStmtExpr(
      s,
      (e) => (s.s === 'assignOp' && e === s.target ? this.expressions.place(e) : this.read(e)),
      (inner) => this.stmt(inner),
    );
  }

  private read(e: Expr): Expr {
    return this.expressions.read(e);
  }

  private placeKept(target: Expr): Expr {
    if (target.op === 'member') return { ...target, base: this.placeKept(target.base) };
    if (target.op !== 'index') return target;
    return { ...target, base: this.placeKept(target.base), idx: this.read(target.idx) };
  }

  private nameOf(name: string, { type }: Expr): Expr {
    return { op: 'varref', type, name };
  }

  private variable(s: Stmt & { s: 'var' }): Stmt {
    const name: Expr = { op: 'varref', type: s.type, name: s.name };
    if (s.init !== undefined)
      return this.given(s, name, s.init, (init, isSplit) => ({
        ...s,
        type: isSplit ? this.plan.types.valueOf(s.type)! : s.type,
        init,
      }));
    if (!this.plan.types.parts.holds(s.type) || !this.plan.isSplit(this.f, name)) return s;
    const type = this.plan.types.valueOf(s.type);
    return type === undefined ? DROPPED : { ...s, type };
  }

  private given(
    s: Stmt,
    root: Expr,
    value: Expr,
    made: (value: Expr, isSplit: boolean) => Stmt,
  ): Stmt {
    if (!this.plan.types.parts.holds(value.type) || !this.plan.isSplit(this.f, root))
      return made(this.read(value), false);
    const isQuietTarget = s.s !== 'assign' || this.expressions.canDivide(s.target);
    if (!isQuietTarget || !this.expressions.canSettle(value)) {
      this.expressions.keepWhole(root);
      return s;
    }
    const left = this.expressions.leftOf(value);
    if (left === undefined) return DROPPED;
    return left.type.kind === 'void' ? { s: 'call', expr: left } : made(left, true);
  }

  private discarded(s: Stmt & { s: 'call' }): Stmt {
    if (!this.plan.types.parts.holds(s.expr.type) || !this.expressions.canSettle(s.expr))
      return { ...s, expr: this.read(s.expr) };
    const left = this.expressions.leftOf(s.expr);
    return left === undefined ? DROPPED : { ...s, expr: left };
  }

  private returned(s: Stmt & { s: 'return' }): Stmt {
    if (s.expr === undefined) return s;
    if (!this.plan.isResultSplit(this.f)) return { ...s, expr: this.read(s.expr) };
    if (!this.expressions.canSettle(s.expr)) {
      this.plan.keepResultWhole(this.f);
      return s;
    }
    const { expr, ...alone } = s;
    const left = this.expressions.leftOf(expr!);
    return left === undefined ? alone : { ...alone, expr: left };
  }
}

function withDeclarations(funcs: readonly FuncDecl[]): FuncDecl[] {
  const made = new Map(funcs.map((f) => [f.name, { ...f }]));
  const expr = (e: Expr): Expr => {
    const inner = mapChildren(e, expr);
    return inner.op === 'call' && made.has(inner.fn)
      ? { ...inner, declRef: made.get(inner.fn)! }
      : inner;
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, expr, stmt);
  for (const f of made.values()) Object.assign(f, { body: f.body.map(stmt) });
  return [...made.values()];
}

function holdsAnything({ funcs }: ModuleDecl, types: ValueTypes): boolean {
  let found = false;
  const visit = (s: Stmt): void => {
    if (s.s === 'var') found ||= types.parts.holds(s.type);
    if (s.s === 'let') found ||= types.parts.holds(s.expr.type);
    eachStmtExpr(s, (e) => eachExpr(e, (x) => void (found ||= types.isHolder(x.type))), visit);
  };
  for (const f of funcs) {
    found ||= types.isHolder(f.ret) || f.params.some((p) => types.isHolder(p.type));
    f.body.forEach(visit);
  }
  return found;
}

function holdersOf(m: ModuleDecl, names: Names, whole: ReadonlySet<string>): ModuleHolders {
  const types = new ValueTypes(m.structs, names);
  let holders = unresolvedHolders(m, types);
  for (let before: ModuleHolders | undefined; !sameHolders(before, holders, types);) {
    before = holders;
    const stores = new SplitPlan(m, types, whole, names.reserved, holders);
    holders = resolvedHolders(m, types, holders, {
      rootsIn: (f) => stores.rootsIn(f),
      argumentOf: (f, name) => stores.argumentOf(f, name),
    });
  }
  return holders;
}

function variableLeft(v: ModuleVarDecl, plan: SplitPlan): ModuleVarDecl[] {
  const holder = plan.holders.get(v.name);
  if (holder === undefined || !plan.isHolderSplit(v.name, holder)) return [v];
  const type = plan.types.valueOf(v.type);
  return type === undefined ? [] : [{ ...v, type }];
}

export function splitHolders(m: ModuleDecl, names: Names): ModuleDecl {
  if (!holdsAnything(m, new ValueTypes(m.structs, names))) return m;
  const access = new KernelAccess();
  const isQuiet = (expr: Expr): boolean =>
    access.ofStatement({ s: 'return', expr }).writes.length === 0;
  for (let whole: ReadonlySet<string> = new Set(); ;) {
    const types = new ValueTypes(m.structs, names);
    const holders = holdersOf(m, names, whole);
    const plan = new SplitPlan(m, types, whole, names.reserved, holders);
    const funcs = m.funcs.map((f) => new SplitBody(f, plan, isQuiet).rewritten());
    const vars = (m.vars ?? []).flatMap((v) => variableLeft(v, plan));
    const next = plan.wholeNext();
    if (next.size > whole.size) {
      whole = next;
      continue;
    }
    for (const [holder, decl] of types.made) {
      names.valueStructs.set(holder, decl);
      names.reserved.add(decl.name);
    }
    return {
      ...m,
      funcs: withDeclarations(funcs),
      vars,
      structs: [...m.structs, ...types.made.values()],
    };
  }
}
