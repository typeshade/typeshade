import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { optionalInner } from '../optional.js';
import { unionMembers } from '../union/registry.js';
import type { Child } from './arguments.js';
import { isLateDefault, standsForNoArgument } from './moved.js';
import { pendingIn, writesOfPending } from './pending.js';
import { writesIn, type Fn } from './writes.js';

interface Late {
  readonly given: Expr;
  readonly fallback: Expr;
  readonly on: (given: Expr) => Expr;
}

function givenTestedBy(cond: Expr): Expr | undefined {
  const test = cond.op === 'logical' ? cond.a : cond;
  if (test.op === 'member') return test.base;
  if (test.op !== 'compare' || test.a.op !== 'member' || test.a.field !== 'tag') return undefined;
  return test.a.base;
}

function lateOf(e: Expr): Late | undefined {
  if (!isLateDefault(e) || standsForNoArgument(e)) return undefined;
  if (e.op === 'call') {
    const [given, fallback] = e.args;
    return { given: given!, fallback: fallback!, on: (v) => ({ ...e, args: [v, fallback!] }) };
  }
  if (e.op !== 'select') return undefined;
  const given = givenTestedBy(e.cond);
  if (given === undefined) return undefined;
  const on = (v: Expr): Expr => {
    const swap = (x: Expr): Expr => (x === given ? v : mapChildren(x, swap));
    return { ...e, cond: swap(e.cond), ifTrue: swap(e.ifTrue) };
  };
  return { given, fallback: e.ifFalse, on };
}

const PLAIN: ReadonlySet<ShaderType['kind']> = new Set(['scalar', 'f64', 'vec', 'vec64']);

export function isPlainValue(t: ShaderType): boolean {
  const held = optionalInner(t) ?? t;
  return (unionMembers(held) ?? [held]).every((m) => PLAIN.has(m.kind));
}

function objectsRead(e: Expr, fn: Fn): ReadonlySet<string> {
  const names = new Set<string>();
  const seen = new Set<FuncDecl>();
  const inExpr = (x: Expr, own: ReadonlySet<string>): void =>
    eachExpr(x, (c) => {
      const isStored = (c.op === 'varref' || c.op === 'param') && !isPlainValue(c.type);
      if (isStored && !own.has(c.name)) names.add(c.name);
      const callee = c.op === 'call' ? (c.declRef ?? fn.byName.get(c.fn)) : undefined;
      if (callee === undefined || seen.has(callee)) return;
      seen.add(callee);
      const made = new Set<string>();
      const inStmt = (s: Stmt): void => {
        if (s.s === 'var' || s.s === 'let') made.add(s.name);
        eachStmtExpr(s, (inner) => inExpr(inner, made), inStmt);
      };
      callee.body.forEach(inStmt);
    });
  inExpr(e, new Set());
  return names;
}

const isUntouched = (children: readonly Child[], fn: Fn): boolean => {
  const written = writtenByDefaults(children, fn);
  return children.every(
    ({ expr }) =>
      isPlainValue(expr.type) ||
      standsForNoArgument(expr) ||
      [...objectsRead(expr, fn)].every((name) => !written.has(name)),
  );
};

export const hasLateDefault = (children: readonly Child[], fn: Fn): boolean =>
  children.some(({ expr }, i) => {
    const next = children[i + 1]?.expr;
    if (!standsForNoArgument(expr)) return lateOf(expr) !== undefined;
    return next !== undefined && !standsForNoArgument(next);
  }) && isUntouched(children, fn);

export const givenOf = (children: readonly Child[]): Child[] =>
  children.flatMap((c) =>
    standsForNoArgument(c.expr) ? [] : [{ ...c, expr: lateOf(c.expr)?.given ?? c.expr }],
  );

export function writtenByDefaults(children: readonly Child[], fn: Fn): ReadonlySet<string> {
  const defaults = children.flatMap(({ expr }) =>
    standsForNoArgument(expr) ? [expr] : (lateOf(expr)?.fallback ?? []),
  );
  return new Set([
    ...defaults.flatMap((d) => [...writesIn(d, fn)]),
    ...writesOfPending(
      defaults.flatMap((d) => pendingIn(d, fn)),
      fn,
    ),
  ]);
}

export function withDefaults(children: readonly Child[], taken: readonly Expr[]): Child[] {
  const given = taken.values();
  return children.map((child) => {
    const { expr, live, place, keptObject, givenBack } = child;
    if (standsForNoArgument(expr)) return child;
    const value = given.next().value!;
    const late = lateOf(expr);
    if (late !== undefined) return { expr: late.on(value), place: place === true };
    const isPlace = place === true || keptObject === true || givenBack !== undefined;
    return { expr: value, live: live === true, place: isPlace };
  });
}
