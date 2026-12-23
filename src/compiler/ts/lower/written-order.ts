// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { droppedBy, hoistedOf, UNORDERED, type Hoisted } from '../hoisted.js';
import { isPlace, rootName } from '../place-chain.js';
import { isOrderedSelect } from '../sequence/ordered-select.js';
import {
  argumentStays,
  effectsOf,
  isValue,
  overtakes,
  type Effects,
} from './written-order/effects.js';
import { sharedNamesOf, type IsShared } from './written-order/shared.js';

interface Operand {
  readonly expr: Expr;
  readonly stays?: boolean;
}

interface Done {
  readonly stmt: Stmt;
  effects?: Effects;
}

const nothing = (): void => {};

export function inWrittenOrder(
  hoisted: Hoisted,
  list: readonly Stmt[],
  scope: LoweringScope,
): Stmt[] {
  return hoisted.length === 0 ? [...list] : new Turns(hoisted[UNORDERED], list, scope).run();
}

class Turns {
  private readonly done: Done[] = [];
  private readonly waiting: Set<number>;
  private readonly naming = new Map<string, number[]>();
  private readonly unread: ReadonlySet<number>;
  private readonly isShared: IsShared;

  constructor(
    private readonly hoisted: readonly Stmt[],
    private readonly list: readonly Stmt[],
    private readonly scope: LoweringScope,
  ) {
    this.isShared = sharedNamesOf(scope);
    this.waiting = new Set(hoisted.keys());
    hoisted.forEach((s, i) => this.note(s, i));
    this.unread = this.unreadFrom(list);
  }

  run(): Stmt[] {
    const last = this.list.length - 1;
    for (const [i, s] of this.list.entries()) {
      this.done.push({ stmt: this.step(s, i === last ? () => this.runUnread() : nothing) });
    }
    this.runUnread();
    return this.done.map((d) => d.stmt);
  }

  private note(s: Stmt, i: number): void {
    const name =
      s.s === 'let' || s.s === 'var'
        ? s.name
        : s.s === 'assign' || s.s === 'assignOp'
          ? rootName(s.target)
          : undefined;
    if (name !== undefined) {
      const at = this.naming.get(name) ?? [];
      if (!at.includes(i)) this.naming.set(name, [...at, i]);
    }
    eachStmtExpr(s, nothing, (b) => this.note(b, i));
  }

  private unreadFrom(list: readonly Stmt[]): ReadonlySet<number> {
    const unread = new Set(this.hoisted.keys());
    const read = (e: Expr): void => {
      const names = e.op === 'varref' ? [e.name] : droppedBy(e);
      for (const i of names.flatMap((name) => this.naming.get(name) ?? []))
        if (unread.delete(i)) eachStmtExpr(this.hoisted[i]!, (x) => eachExpr(x, read));
    };
    for (const s of list) eachStmtExpr(s, (e) => eachExpr(e, read));
    return unread;
  }

  private runUnread(before = this.hoisted.length): void {
    for (const i of this.unread) if (i < before) this.runHoisted(i);
  }

  private runHoisted(i: number): void {
    if (!this.waiting.delete(i)) return;
    this.runUnread(i);
    this.done.push({ stmt: this.settled(this.step(this.hoisted[i]!)) });
  }

  private settled(s: Stmt): Stmt {
    if (s.s !== 'if') return s;
    const body = (b: readonly Stmt[]): Stmt[] =>
      inWrittenOrder(hoistedOf(b.slice(0, -1)), b.slice(-1), this.scope);
    return {
      ...s,
      arms: s.arms.map((a) => ({ ...a, body: body(a.body) })),
      elseBody: s.elseBody && body(s.elseBody),
    };
  }

  private demand(e: Expr): void {
    if (e.op === 'varref') this.runNamed(e.name);
    else droppedBy(e).forEach((name) => this.runNamed(name));
  }

  private runNamed(name: string): void {
    for (const i of this.naming.get(name) ?? []) this.runHoisted(i);
  }

  private demandAll(s: Stmt): void {
    eachStmtExpr(s, (e) => eachExpr(e, (x) => this.demand(x)));
  }

  private step(s: Stmt, end: () => void = nothing): Stmt {
    const rest = (): void => {
      this.demandAll(s);
      end();
    };
    const one = (e: Expr): Expr => this.inTurn([{ expr: e }], rest)[0]!;
    switch (s.s) {
      case 'let':
      case 'call': {
        const expr = one(s.expr);
        return expr === s.expr ? s : { ...s, expr };
      }
      case 'return': {
        const expr = s.expr && one(s.expr);
        return expr === s.expr ? s : { ...s, expr };
      }
      case 'var': {
        const init = s.init && one(s.init);
        return init === s.init ? s : { ...s, init };
      }
      case 'switch': {
        const scrut = one(s.scrut);
        return scrut === s.scrut ? s : { ...s, scrut };
      }
      case 'if': {
        const [first, ...arms] = s.arms;
        const cond = one(first!.cond);
        return cond === first!.cond ? s : { ...s, arms: [{ ...first!, cond }, ...arms] };
      }
      case 'for': {
        const init = this.step(s.init, rest);
        return init === s.init ? s : { ...s, init };
      }
      case 'assign': {
        const [target, expr] = this.inTurn([{ expr: s.target, stays: true }, s], rest);
        return target === s.target && expr === s.expr ? s : { ...s, target: target!, expr: expr! };
      }
      case 'assignOp':
        return this.compound(s, rest);
      default:
        rest();
        return s;
    }
  }

  private compound(s: Stmt & { s: 'assignOp' }, rest: () => void): Stmt {
    const place = this.evaluate(s.target);
    const at = this.done.length;
    const [expr] = this.inTurn([s], rest);
    if (!this.overtaken(place, at)) {
      const target = this.keep(place, at, true);
      return target === s.target && expr === s.expr ? s : { ...s, target, expr: expr! };
    }
    const count = this.done.length;
    const target = this.keepIndexes(place, at, true);
    const old = this.hold(target, at + this.done.length - count);
    const { s: _, bop, ...stmt } = s;
    return {
      ...stmt,
      s: 'assign',
      target,
      expr: { op: 'binop', type: target.type, bop, a: old, b: expr! },
    };
  }

  private inTurn(operands: readonly Operand[], rest: () => void = nothing): Expr[] {
    const ready = operands.map((o) => ({ expr: this.evaluate(o.expr), at: this.done.length }));
    rest();
    const out: Expr[] = [];
    for (let i = ready.length - 1; i >= 0; i--)
      out[i] = this.keep(ready[i]!.expr, ready[i]!.at, operands[i]!.stays === true);
    return out;
  }

  private evaluate(e: Expr): Expr {
    const children: Expr[] = [];
    mapChildren(e, (c) => (children.push(c), c));
    if (children.length === 0) {
      this.demand(e);
      return e;
    }
    const ordered = e.op === 'select' && (isOrderedSelect(e) || e.cond.type.kind === 'vec');
    const lazy = !ordered && (e.op === 'select' || e.op === 'logical' || e.op === 'matchExpr');
    const operands = children.map((expr, i) => ({
      expr,
      stays: isPlace(e) ? i === 0 : argumentStays(e, i, this.scope),
    }));
    const out = lazy
      ? this.inTurn(operands.slice(0, 1), () =>
          children.slice(1).forEach((c) => eachExpr(c, (x) => this.demand(x))),
        )
      : ordered
        ? this.inTurn([...operands].reverse()).reverse()
        : this.inTurn(operands, () => this.demand(e));
    if (out.every((c, i) => c === children[i])) return e;
    let at = 0;
    return mapChildren(e, (c) => out[at++] ?? c);
  }

  private keep(e: Expr, at: number, stays: boolean): Expr {
    if (at === this.done.length) return e;
    if (isPlace(e) && (stays || !isValue(e))) return this.keepIndexes(e, at, false);
    return this.overtaken(e, at) ? this.hold(e, at) : e;
  }

  private keepIndexes(e: Expr, at: number, all: boolean): Expr {
    if (e.op === 'member') {
      const base = this.keepIndexes(e.base, at, all);
      return base === e.base ? e : { ...e, base };
    }
    if (e.op !== 'index') return e;
    const held = e.idx.op !== 'lit' && (all || this.overtaken(e.idx, at));
    const idx = held ? this.hold(e.idx, at) : e.idx;
    const base = this.keepIndexes(e.base, at, all);
    return base === e.base && idx === e.idx ? e : { ...e, base, idx };
  }

  private overtaken(e: Expr, at: number): boolean {
    if (e.op === 'lit' || at === this.done.length) return false;
    const waits = effectsOf(e, this.scope, this.isShared);
    return this.done
      .slice(at)
      .some((d) => overtakes((d.effects ??= effectsOf(d.stmt, this.scope, this.isShared)), waits));
  }

  private hold(expr: Expr, at: number): Expr {
    const name = this.scope.defineTemp('_held', expr.type);
    this.done.splice(at, 0, { stmt: { s: 'let', name, expr } });
    return { op: 'varref', type: expr.type, name };
  }
}
