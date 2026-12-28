import type { Expr, Stmt } from '../../ir/index.js';
import { eachStmtExpr } from '../../ir/visit.js';
import { zeroValue } from '../zero-value.js';
import type { Ctx } from './context.js';
import { framedType, RecursionRefusal } from './frames.js';
import { hasCallTo } from './groups.js';
import { keepsLoop } from './written.js';
import { assign, lowerCallStatement, lowerExpr, rename } from './lower-expr.js';

function holdsGroupCall(s: Stmt, c: Ctx): boolean {
  let found = false;
  const scan = (x: Stmt): void =>
    eachStmtExpr(
      x,
      (e) => {
        found ||= hasCallTo(e, c.group.names);
      },
      scan,
    );
  scan(s);
  return found;
}

function leaves(list: readonly Stmt[], loop: boolean, inSwitch: boolean): boolean {
  return list.some((s) => {
    switch (s.s) {
      case 'return':
        return true;
      case 'break':
        return !loop && !inSwitch;
      case 'continue':
        return !loop;
      case 'if':
        return (
          s.arms.some((a) => leaves(a.body, loop, inSwitch)) ||
          leaves(s.elseBody ?? [], loop, inSwitch)
        );
      case 'for':
        return leaves(s.body, true, inSwitch);
      case 'switch':
        return (
          s.cases.some((k) => leaves(k.body, loop, true)) || leaves(s.defaultBody ?? [], loop, true)
        );
      default:
        return false;
    }
  });
}

function keepLocal(name: string, hidden: Map<string, string>, c: Ctx): string {
  const { locals, frames } = c.group;
  const own = locals.has(name) ? frames.fresh(name) : name;
  locals.add(own);
  hidden.set(name, own);
  return own;
}

function plain(s: Stmt, hidden: Map<string, string>, c: Ctx): Stmt {
  const r = (e: Expr): Expr => rename(e, c, hidden);
  const block = (list: readonly Stmt[], outer: ReadonlyMap<string, string>): Stmt[] => {
    const here = new Map(outer);
    return list.map((x) => plain(x, here, c));
  };
  switch (s.s) {
    case 'let': {
      const expr = r(s.expr);
      return { ...s, name: keepLocal(s.name, hidden, c), expr };
    }
    case 'var': {
      const init = s.init === undefined ? {} : { init: r(s.init) };
      return { ...s, name: keepLocal(s.name, hidden, c), ...init };
    }
    case 'assign':
    case 'assignOp':
      return { ...s, target: r(s.target), expr: r(s.expr) };
    case 'call':
      return { ...s, expr: r(s.expr) };
    case 'if':
      return {
        ...s,
        arms: s.arms.map((a) => ({ cond: r(a.cond), body: block(a.body, hidden) })),
        ...(s.elseBody === undefined ? {} : { elseBody: block(s.elseBody, hidden) }),
      };
    case 'for': {
      const inner = new Map(hidden);
      const init = plain(s.init, inner, c);
      const counted = s.counted && inner.get(s.counted.name);
      const kept = {
        ...s,
        ...(counted === undefined ? {} : { counted: { ...s.counted!, name: counted } }),
        init,
        cond: rename(s.cond, c, inner),
        update: plain(s.update, inner, c),
        body: block(s.body, inner),
      };
      return keepsLoop(kept, s);
    }
    case 'switch':
      return {
        ...s,
        scrut: r(s.scrut),
        cases: s.cases.map((k) => ({ values: k.values, body: block(k.body, hidden) })),
        ...(s.defaultBody === undefined ? {} : { defaultBody: block(s.defaultBody, hidden) }),
      };
    default:
      return s;
  }
}

function continueTarget(c: Ctx): number | undefined {
  for (let i = c.loops.length - 1; i >= 0; i--) {
    const at = c.loops[i]!.cont;
    if (at !== undefined) return at;
  }
  return undefined;
}

function declare(c: Ctx, name: string, type: Expr['type']): Expr {
  framedType(c.fn.name, type);
  const field = c.group.frames.field(`_rs_v_${name}`, type);
  c.scopes[c.scopes.length - 1]!.set(name, field);
  return c.group.frames.top(field);
}

function block(list: readonly Stmt[], c: Ctx): void {
  c.scopes.push(new Map());
  for (const s of list) stmt(s, c);
  c.scopes.pop();
}

function stmt(s: Stmt, c: Ctx): void {
  const { blocks } = c.group;
  c.used.clear();
  const isDeclaration = s.s === 'let' || s.s === 'var';
  if (!isDeclaration && !holdsGroupCall(s, c) && !leaves([s], false, false)) {
    blocks.emit(plain(s, new Map(), c));
    return;
  }
  switch (s.s) {
    case 'let': {
      const value = lowerExpr(s.expr, c);
      blocks.emit(assign(declare(c, s.name, value.type), value));
      return;
    }
    case 'var': {
      const value =
        s.init === undefined ? zeroValue(s.type, c.group.structs) : lowerExpr(s.init, c);
      blocks.emit(assign(declare(c, s.name, s.type), value));
      return;
    }
    case 'assign':
    case 'assignOp': {
      const target = lowerExpr(s.target, c);
      blocks.emit({ ...s, target, expr: lowerExpr(s.expr, c) });
      return;
    }
    case 'call': {
      const expr = lowerCallStatement(s.expr, c);
      if (expr !== undefined) blocks.emit({ ...s, expr });
      return;
    }
    case 'return': {
      if (s.expr !== undefined)
        blocks.emit(
          assign(
            { op: 'varref', type: c.fn.ret, name: c.group.result.get(c.fn.name)! },
            lowerExpr(s.expr, c),
          ),
        );
      blocks.pop();
      return;
    }
    case 'break':
      blocks.jump(c.loops[c.loops.length - 1]!.brk);
      return;
    case 'continue':
      blocks.jump(continueTarget(c)!);
      return;
    case 'if': {
      const join = blocks.open();
      for (const arm of s.arms) {
        c.used.clear();
        const yes = blocks.open();
        const no = blocks.open();
        blocks.branch(lowerExpr(arm.cond, c), yes, no);
        blocks.begin(yes);
        block(arm.body, c);
        blocks.jump(join);
        blocks.begin(no);
      }
      block(s.elseBody ?? [], c);
      blocks.jump(join);
      blocks.begin(join);
      return;
    }
    case 'for': {
      c.scopes.push(new Map());
      stmt(s.init, c);
      const head = blocks.open();
      const body = blocks.open();
      const step = blocks.open();
      const exit = blocks.open();
      blocks.jump(head);
      blocks.begin(head);
      c.used.clear();
      blocks.branch(lowerExpr(s.cond, c), body, exit);
      blocks.begin(body);
      c.loops.push({ brk: exit, cont: step });
      block(s.body, c);
      c.loops.pop();
      blocks.jump(step);
      blocks.begin(step);
      stmt(s.update, c);
      blocks.jump(head);
      blocks.begin(exit);
      c.scopes.pop();
      return;
    }
    case 'switch': {
      const exit = blocks.open();
      const ids = s.cases.map(() => blocks.open());
      const other = s.defaultBody === undefined ? exit : blocks.open();
      const enclosing = continueTarget(c);
      blocks.select(
        lowerExpr(s.scrut, c),
        s.cases.map((k, i) => ({ values: [...k.values], to: ids[i]! })),
        other,
      );
      const run = (body: readonly Stmt[], id: number): void => {
        blocks.begin(id);
        c.loops.push({ brk: exit, cont: enclosing });
        block(body, c);
        c.loops.pop();
        blocks.jump(exit);
      };
      s.cases.forEach((k, i) => run(k.body, ids[i]!));
      if (s.defaultBody !== undefined) run(s.defaultBody, other);
      blocks.begin(exit);
      return;
    }
    case 'discard':
      blocks.emit(s);
      return;
    default:
      throw new RecursionRefusal(
        c.fn.name,
        { kind: 'raw' },
        `Recursion in "${c.fn.name}" meets a statement that carries target text`,
      );
  }
}

export function flatten(c: Ctx): void {
  block(c.fn.body, c);
  if (!c.group.blocks.closed) c.group.blocks.pop();
}
