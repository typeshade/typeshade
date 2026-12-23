import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { isCopy } from '../copied-value.js';
import { isPlace, type Call, type Fn } from './writes.js';

type Rebuild = (object: Expr) => Expr;

interface GivenBack {
  readonly param: number;
  readonly rebuild: Rebuild;
  readonly path: string;
}

const itself: Rebuild = (object) => object;

function eachStmt(body: readonly Stmt[], visit: (s: Stmt) => void): void {
  for (const s of body) {
    visit(s);
    eachStmtExpr(
      s,
      () => undefined,
      (inner) => eachStmt([inner], visit),
    );
  }
}

function valuesOf(name: string, callee: FuncDecl): readonly Expr[] {
  const values: Expr[] = [];
  eachStmt(callee.body, (s) => {
    if (s.s === 'var' && s.name === name && s.init !== undefined) values.push(s.init);
    else if (s.s === 'let' && s.name === name) values.push(s.expr);
    else if (s.s === 'assign' && s.target.op === 'varref' && s.target.name === name)
      values.push(s.expr);
  });
  return values;
}

function partsGiven(
  callee: FuncDecl,
  fn: Fn,
  seen: ReadonlySet<unknown>,
): readonly (GivenBack | undefined)[] {
  if (seen.has(callee)) return [];
  const follow = (e: Expr, within: ReadonlySet<unknown>): readonly (GivenBack | undefined)[] => {
    if (isCopy(e)) return [undefined];
    if (e.op === 'param' || e.op === 'varref') {
      const param = callee.params.findIndex((p) => p.name === e.name);
      if (param >= 0) return [{ param, rebuild: itself, path: '' }];
      const values = within.has(e.name) ? [] : valuesOf(e.name, callee);
      const inside = new Set([...within, e.name]);
      return values.length === 0 ? [undefined] : values.flatMap((v) => follow(v, inside));
    }
    if (e.op === 'member') {
      return follow(e.base, within).map(
        (g) =>
          g && {
            param: g.param,
            rebuild: (object) => ({ ...e, base: g.rebuild(object) }),
            path: `${g.path}.${e.field}`,
          },
      );
    }
    if (e.op === 'select') return [e.ifTrue, e.ifFalse].flatMap((arm) => follow(arm, within));
    if (e.op !== 'call') return [undefined];
    const inner = fn.byName.get(e.fn);
    if (inner === undefined) return [undefined];
    return partsGiven(inner, fn, new Set([...within, callee])).flatMap((g) =>
      g === undefined
        ? [undefined]
        : follow(e.args[g.param]!, within).map(
            (o) =>
              o && {
                param: o.param,
                rebuild: (object) => g.rebuild(o.rebuild(object)),
                path: o.path + g.path,
              },
          ),
    );
  };
  const out: (GivenBack | undefined)[] = [];
  eachStmt(callee.body, (s) => {
    if (s.s === 'return' && s.expr !== undefined) out.push(...follow(s.expr, seen));
  });
  return out;
}

const givenBy = (call: Call, fn: Fn): readonly (GivenBack | undefined)[] => {
  const callee = fn.byName.get(call.fn);
  return callee === undefined ? [] : partsGiven(callee, fn, new Set());
};

export function objectsGivenBy(e: Expr, fn: Fn): readonly Expr[] {
  if (isCopy(e)) return [];
  if (isPlace(e)) return [e];
  if (e.op === 'member') return objectsGivenBy(e.base, fn).map((base) => ({ ...e, base }));
  if (e.op !== 'call') return [];
  return givenBy(e, fn).flatMap((g) =>
    g === undefined ? [] : objectsGivenBy(e.args[g.param]!, fn).map(g.rebuild),
  );
}

export interface OnePlace {
  readonly place: Expr;
  readonly runOn: (object: Expr, run: (call: Expr) => void) => Expr;
}

export function onePlaceGivenBy(e: Expr, fn: Fn): OnePlace | undefined {
  if (isCopy(e)) return undefined;
  if (isPlace(e)) return { place: e, runOn: itself };
  if (e.op === 'member') {
    const base = onePlaceGivenBy(e.base, fn);
    return base && { ...base, runOn: (object, run) => ({ ...e, base: base.runOn(object, run) }) };
  }
  if (e.op !== 'call') return undefined;
  const given = givenBy(e, fn);
  const [first] = given;
  if (first === undefined) return undefined;
  if (!given.every((g) => g?.param === first.param && g.path === first.path)) return undefined;
  const inner = onePlaceGivenBy(e.args[first.param]!, fn);
  return (
    inner && {
      place: inner.place,
      runOn: (object, run) => {
        const at = inner.runOn(object, run);
        run({ ...e, args: e.args.map((a, i) => (i === first.param ? at : a)) });
        return first.rebuild(at);
      },
    }
  );
}
