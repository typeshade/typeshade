import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { optionalInner } from '../optional.js';
import { unionMembers } from '../union/registry.js';
import type { Child } from './arguments.js';
import { isLateDefault, standsForNoArgument } from './moved.js';
import { objectsGivenBy } from './given-back.js';
import { pendingIn, waitingStatements, writesOfPending } from './pending.js';
import { isPlace, readsAny, writesIn, type Fn } from './writes.js';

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

function namesRead(e: Expr, fn: Fn, isAsked: (t: ShaderType) => boolean): readonly string[] {
  const names = new Set<string>();
  const seen = new Set<FuncDecl>();
  const inExpr = (x: Expr, own: ReadonlySet<string>): void =>
    eachExpr(x, (c) => {
      const isStored = (c.op === 'varref' || c.op === 'param') && isAsked(c.type);
      if (isStored && !own.has(c.name)) names.add(c.name);
      const callee = c.op === 'call' ? (c.declRef ?? fn.byName.get(c.fn)) : undefined;
      if (callee === undefined || seen.has(callee)) return;
      seen.add(callee);
      const made = new Set(callee.params.map((p) => p.name));
      const inStmt = (s: Stmt): void => {
        if (s.s === 'var' || s.s === 'let') made.add(s.name);
        eachStmtExpr(s, (inner) => inExpr(inner, made), inStmt);
      };
      callee.body.forEach(inStmt);
    });
  inExpr(e, new Set());
  return [...names];
}

const isObject = (t: ShaderType): boolean => !isPlainValue(t);

const writtenIn = (e: Expr, fn: Fn): ReadonlySet<string> =>
  new Set([...writesIn(e, fn), ...writesOfPending(pendingIn(e, fn), fn)]);

const fallbackOf = (e: Expr): Expr | undefined =>
  standsForNoArgument(e) ? e : lateOf(e)?.fallback;

const givenBy = (e: Expr): Expr => lateOf(e)?.given ?? e;

const unwrapped = (e: Expr): Expr =>
  e.op === 'construct' && optionalInner(e.type) !== undefined ? unwrapped(e.args[0]!) : e;

const isReplacedBy = (object: Expr, fallbacks: readonly Expr[], fn: Fn): boolean =>
  fn.objects.fateOf(object, fallbacks, fn.self, waitingStatements(fn)).endsWith('replaced');

function isReadAtTheCall(child: Child, fallbacks: readonly Expr[], fn: Fn): boolean {
  const { expr, place, givenBack } = child;
  if (givenBack !== undefined) return true;
  const named = unwrapped(givenBy(expr));
  if (place !== true || !isPlace(named)) return false;
  return !isReplacedBy(named, fallbacks, fn);
}

function canRunLate(children: readonly Child[], fn: Fn): boolean {
  const written = writtenByDefaults(children, fn);
  const fallbacks = children.flatMap(({ expr }) => fallbackOf(expr) ?? []);
  return children.every(
    (child) =>
      isPlainValue(child.expr.type) ||
      standsForNoArgument(child.expr) ||
      namesRead(child.expr, fn, isObject).every((name) => !written.has(name)) ||
      isReadAtTheCall(child, fallbacks, fn),
  );
}

const movesADefault = (children: readonly Child[]): boolean =>
  children.some(({ expr }, i) => {
    const next = children[i + 1]?.expr;
    if (!standsForNoArgument(expr)) return lateOf(expr) !== undefined;
    return next !== undefined && !standsForNoArgument(next);
  });

function isGivenByReference(e: Expr, fallback: Expr, fn: Fn): boolean {
  if (!isObject(e.type)) return false;
  const named = unwrapped(e);
  const places = isPlace(named) ? [named] : objectsGivenBy(named, fn);
  return places.length > 0 && places.every((place) => !isReplacedBy(place, [fallback], fn));
}

function isOvertaken(fallback: Expr, later: Expr, fn: Fn): boolean {
  const writes = writtenIn(later, fn);
  const written = writtenIn(fallback, fn);
  const readsWritten = isGivenByReference(later, fallback, fn)
    ? namesRead(later, fn, isPlainValue).some((name) => written.has(name))
    : readsAny(later, written, fn);
  return readsAny(fallback, writes, fn) || [...writes].some((n) => written.has(n)) || readsWritten;
}

const overtakes = (children: readonly Child[], fn: Fn): boolean =>
  children.some(({ expr }, i) => {
    const fallback = fallbackOf(expr);
    return (
      fallback !== undefined &&
      children
        .slice(i + 1)
        .some(
          (later) =>
            !standsForNoArgument(later.expr) && isOvertaken(fallback, givenBy(later.expr), fn),
        )
    );
  });

export function lateDefaults(children: readonly Child[], fn: Fn): 'late' | 'refused' | 'kept' {
  if (!movesADefault(children)) return 'kept';
  if (canRunLate(children, fn)) return 'late';
  return overtakes(children, fn) ? 'refused' : 'kept';
}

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
