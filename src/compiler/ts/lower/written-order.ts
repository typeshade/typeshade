// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { emittedCallee } from '../emitted-callee.js';
import { isObjectType } from '../new-object.js';

interface Effects {
  readonly reads: ReadonlySet<string>;
  readonly writes: ReadonlySet<string>;
  readonly calls: boolean;
  readonly state: boolean;
}

const isPlace = (e: Expr): boolean =>
  e.op === 'member' || e.op === 'index'
    ? isPlace(e.base)
    : e.op === 'varref' || e.op === 'param' || e.op === 'externref';

const childrenOf = (e: Expr): Expr[] => {
  const children: Expr[] = [];
  mapChildren(e, (c) => (children.push(c), c));
  return children;
};

const meet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  [...a].some((name) => b.has(name));

const conflict = (ahead: Effects, later: Effects): boolean =>
  meet(later.writes, ahead.reads) ||
  meet(ahead.writes, later.reads) ||
  (later.calls && (ahead.calls || ahead.state));

export function inWrittenOrder(
  hoisted: readonly Stmt[],
  list: readonly Stmt[],
  scope: LoweringScope,
): Stmt[] {
  if (hoisted.length === 0) return [...list];
  const calleeOf = (e: Expr): FuncDecl | undefined =>
    e.op === 'call' ? (emittedCallee(scope, e.fn) ?? e.declRef) : undefined;

  const effectsOf = (stmts: readonly Stmt[], exprs: readonly Expr[] = []): Effects => {
    const reads = new Set<string>();
    const writes = new Set<string>();
    let calls = false;
    let state = false;
    const write = (place: Expr): void => {
      let at = place;
      while (at.op === 'member' || at.op === 'index') at = at.base;
      if (at.op === 'varref' || at.op === 'param') writes.add(at.name);
    };
    const visit = (e: Expr): void => {
      if (e.op === 'varref' || e.op === 'param') {
        reads.add(e.name);
        const kind = scope.resolveIr(e.name)?.kind;
        state ||= kind === 'binding' || kind === 'modvar';
      }
      const callee = calleeOf(e);
      if (callee === undefined || e.op !== 'call') return;
      calls = true;
      e.args.forEach((arg, i) => callee.params[i]?.mode === 'inout' && write(arg));
    };
    const run = (s: Stmt): void => {
      if (s.s === 'let' || s.s === 'var') writes.add(s.name);
      if (s.s === 'assign' || s.s === 'assignOp') write(s.target);
      eachStmtExpr(s, (e) => eachExpr(e, visit), run);
    };
    stmts.forEach(run);
    for (const e of exprs) eachExpr(e, visit);
    return { reads, writes, calls, state };
  };

  const naming = new Map<string, number[]>();
  hoisted.forEach((s, i) => {
    if (s.s === 'let' || s.s === 'var') naming.set(s.name, [i]);
    if (s.s === 'if')
      eachStmtExpr(
        s,
        () => {},
        (b) => {
          if (b.s === 'assign' && b.target.op === 'varref') naming.get(b.target.name)?.push(i);
        },
      );
  });
  const needed = (stmts: readonly Stmt[], exprs: readonly Expr[] = []): number[] => {
    const found = new Set<number>();
    const visit = (e: Expr): void => {
      if (e.op !== 'varref') return;
      for (const i of naming.get(e.name) ?? []) {
        if (found.has(i)) continue;
        found.add(i);
        eachStmtExpr(hoisted[i]!, (x) => eachExpr(x, visit));
      }
    };
    for (const s of stmts) eachStmtExpr(s, (e) => eachExpr(e, visit));
    for (const e of exprs) eachExpr(e, visit);
    return [...found].sort((a, b) => a - b);
  };

  const held: Stmt[][] = hoisted.map(() => []);
  const keep = (e: Expr, later: readonly number[]): Expr => {
    const name = scope.defineTemp('_held', e.type);
    held[later[0]!]!.push({ s: 'let', name, expr: e });
    return { op: 'varref', type: e.type, name };
  };
  const clashes = (e: Expr, later: readonly number[]): boolean =>
    later.length > 0 &&
    (needed([], [e]).at(-1) ?? -1) < later[0]! &&
    conflict(effectsOf([], [e]), effectsOf(later.map((i) => hoisted[i]!)));
  const holdPlace = (e: Expr, later: readonly number[], all = false): Expr => {
    if (e.op !== 'member' && e.op !== 'index') return e;
    const base = holdPlace(e.base, later, all);
    if (e.op === 'member') return base === e.base ? e : { ...e, base };
    const fixed = e.idx.op === 'lit' || !(all || clashes(e.idx, later));
    if (fixed && base === e.base) return e;
    return { ...e, base, idx: fixed ? e.idx : keep(e.idx, later) };
  };
  const hold = (e: Expr, later: readonly number[], place: boolean): Expr => {
    if (isPlace(e) && (place || isObjectType(e.type))) return holdPlace(e, later);
    return clashes(e, later) ? keep(e, later) : e;
  };

  const walk = (e: Expr): Expr => {
    const children = childrenOf(e);
    const inTurn = e.op === 'select' || e.op === 'logical' || e.op === 'matchExpr' ? 1 : undefined;
    const callee = calleeOf(e);
    const out = children.slice(0, inTurn).map((child, i, turn) => {
      const own = new Set(needed([], [child]));
      const later = needed([], turn.slice(i + 1)).filter((k) => !own.has(k));
      return hold(walk(child), later, callee?.params[i]?.mode === 'inout');
    });
    if (out.every((child, i) => child === children[i])) return e;
    let at = 0;
    return mapChildren(e, (c) => out[at++] ?? c);
  };

  const step = (s: Stmt): Stmt => {
    switch (s.s) {
      case 'let':
      case 'call':
        return { ...s, expr: walk(s.expr) };
      case 'return':
        return s.expr === undefined ? s : { ...s, expr: walk(s.expr) };
      case 'var':
        return s.init === undefined ? s : { ...s, init: walk(s.init) };
      case 'switch':
        return { ...s, scrut: walk(s.scrut) };
      case 'for':
        return { ...s, init: step(s.init) };
      case 'if':
        return { ...s, arms: s.arms.map((a, i) => (i === 0 ? { ...a, cond: walk(a.cond) } : a)) };
      case 'assign':
        return {
          ...s,
          target: holdPlace(walk(s.target), needed([], [s.expr])),
          expr: walk(s.expr),
        };
      case 'assignOp': {
        const later = needed([], [s.expr]);
        const reads = clashes(s.target, later);
        const target = holdPlace(walk(s.target), later, reads);
        const old = reads ? keep(target, later) : undefined;
        const expr = walk(s.expr);
        return old === undefined
          ? { ...s, target, expr }
          : {
              s: 'assign',
              target,
              expr: { op: 'binop', type: target.type, bop: s.bop, a: old, b: expr },
            };
      }
      default:
        return s;
    }
  };
  const settled = (body: readonly Stmt[]): Stmt[] =>
    inWrittenOrder(body.slice(0, -1), body.slice(-1), scope);
  const branches = (s: Stmt): Stmt =>
    s.s !== 'if'
      ? s
      : {
          ...s,
          arms: s.arms.map((a) => ({ ...a, body: settled(a.body) })),
          elseBody: s.elseBody && settled(s.elseBody),
        };
  const setup = hoisted.map(step);
  const stepped = list.map(step);
  const laterThan = (i: number): number[] => {
    const own = new Set(needed([list[i]!]));
    return needed(list.slice(i + 1)).filter((k) => !own.has(k));
  };
  const moves = list.some((s, i) => {
    const later = laterThan(i).map((k) => hoisted[k]!);
    return later.length > 0 && conflict(effectsOf([s]), effectsOf(later));
  });
  const rest = stepped.filter((s, i) => {
    const later = moves ? laterThan(i) : [];
    if (later.length > 0) held[later[0]!]!.push(s);
    return later.length === 0;
  });
  const asWritten = held.every((h) => h.length === 0);
  return asWritten
    ? [...hoisted.map(branches), ...list]
    : [...setup.flatMap((s, i) => [...held[i]!, branches(s)]), ...rest];
}
