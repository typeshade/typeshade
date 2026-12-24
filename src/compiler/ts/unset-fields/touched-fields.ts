import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { CLASS_LEVEL, isUnset, partsOf, type Shape } from './shape.js';

export interface Touched {
  readonly fields: Set<string>;
  readonly callees: Set<string>;
  usesWhole: boolean;
}

function touchedBy(f: FuncDecl, byName: ReadonlyMap<string, FuncDecl>): Touched {
  const touched: Touched = { fields: new Set(), callees: new Set(), usesWhole: false };
  const seeBase = (e: Expr): void => {
    if (e.op !== 'varref' && e.op !== 'param') see(e);
  };
  const see = (e: Expr): Expr => {
    if (e.op === 'member') {
      touched.fields.add(e.field);
      seeBase(e.base);
    } else if (e.op === 'call' && byName.has(e.fn)) {
      touched.callees.add(e.fn);
      e.args.forEach(seeBase);
    } else if (e.op === 'varref' || e.op === 'param') {
      touched.usesWhole ||= e.type.kind === 'struct' || e.type.kind === 'array';
    } else mapChildren(e, see);
    return e;
  };
  const visit = (s: Stmt): void => eachStmtExpr(s, see, visit);
  f.body.forEach(visit);
  return touched;
}

export function touchedFields(byName: ReadonlyMap<string, FuncDecl>): ReadonlyMap<string, Touched> {
  const all = new Map([...byName].map(([name, f]) => [name, touchedBy(f, byName)]));
  for (let grew = true; grew;) {
    grew = false;
    for (const touched of all.values()) {
      const before = touched.fields.size;
      const wasWhole = touched.usesWhole;
      for (const name of touched.callees) {
        const callee = all.get(name)!;
        for (const field of callee.fields) touched.fields.add(field);
        touched.usesWhole ||= callee.usesWhole;
      }
      grew ||= touched.fields.size !== before || touched.usesWhole !== wasWhole;
    }
  }
  return all;
}

export function splitFor(
  touched: Touched,
  arg: Shape,
): { given: Shape; kept: readonly (readonly [string, Shape])[] } {
  if (arg === 'set' || isUnset(arg) || touched.usesWhole) return { given: arg, kept: [] };
  const isGiven = (name: string): boolean => name === CLASS_LEVEL || touched.fields.has(name);
  const parts = [...arg.parts];
  return {
    given: partsOf(parts.filter(([name]) => isGiven(name))),
    kept: parts.filter(([name]) => !isGiven(name)),
  };
}
