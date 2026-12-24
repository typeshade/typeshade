import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { CLASS_LEVEL, isUnset, partsOf, withParts, type Shape } from './shape.js';

export interface Touched {
  readonly fields: Set<string>;
  readonly names: Set<string>;
  readonly callees: Set<string>;
  readonly gives: number | undefined;
  usesWhole: boolean;
}

type Functions = ReadonlyMap<string, FuncDecl>;

const holdsParts = (e: Expr): boolean => e.type.kind === 'struct' || e.type.kind === 'array';

function returnedBy(f: FuncDecl): readonly Expr[] {
  const returned: Expr[] = [];
  const visit = (s: Stmt): void => {
    if (s.s === 'return' && s.expr !== undefined) returned.push(s.expr);
    eachStmtExpr(s, () => undefined, visit);
  };
  f.body.forEach(visit);
  return returned;
}

function givenParameters(byName: Functions): ReadonlyMap<string, number | undefined> {
  const known = new Map<string, number | undefined>();
  const parameterOf = (e: Expr, f: FuncDecl): number | undefined => {
    if (e.op === 'param' || e.op === 'varref') {
      const at = f.params.findIndex((p) => p.name === e.name);
      return at < 0 ? undefined : at;
    }
    const callee = e.op === 'call' ? byName.get(e.fn) : undefined;
    const given = callee && givenBy(callee);
    return e.op === 'call' && given !== undefined ? parameterOf(e.args[given]!, f) : undefined;
  };
  const givenBy = (f: FuncDecl): number | undefined => {
    if (known.has(f.name)) return known.get(f.name);
    known.set(f.name, undefined);
    const given = new Set(
      returnedBy(f).map((e) => (holdsParts(e) ? parameterOf(e, f) : undefined)),
    );
    const [only] = given;
    if (given.size === 1) known.set(f.name, only);
    return known.get(f.name);
  };
  for (const f of byName.values()) givenBy(f);
  return known;
}

function touchedBy(f: FuncDecl, byName: Functions, gives: number | undefined): Touched {
  const touched: Touched = {
    fields: new Set(),
    names: new Set(),
    callees: new Set(),
    gives,
    usesWhole: gives === undefined && returnedBy(f).some(holdsParts),
  };
  const seeBase = (e: Expr): void => {
    if (e.op === 'varref') touched.names.add(e.name);
    else if (e.op !== 'param') see(e);
  };
  const see = (e: Expr): Expr => {
    if (e.op === 'member') {
      touched.fields.add(e.field);
      seeBase(e.base);
    } else if (e.op === 'call' && byName.has(e.fn)) {
      touched.callees.add(e.fn);
      e.args.forEach(seeBase);
    } else if (e.op === 'varref' || e.op === 'param') {
      touched.names.add(e.name);
      touched.usesWhole ||= holdsParts(e);
    } else mapChildren(e, see);
    return e;
  };
  const visit = (s: Stmt): void =>
    s.s === 'return' && s.expr !== undefined && gives !== undefined
      ? seeBase(s.expr)
      : eachStmtExpr(s, see, visit);
  f.body.forEach(visit);
  return touched;
}

export function touchedFields(byName: ReadonlyMap<string, FuncDecl>): ReadonlyMap<string, Touched> {
  const given = givenParameters(byName);
  const all = new Map(
    [...byName].map(([name, f]) => [name, touchedBy(f, byName, given.get(name))]),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const touched of all.values()) {
      const before = touched.fields.size + touched.names.size;
      const wasWhole = touched.usesWhole;
      for (const name of touched.callees) {
        const callee = all.get(name)!;
        for (const field of callee.fields) touched.fields.add(field);
        for (const n of callee.names) touched.names.add(n);
        touched.usesWhole ||= callee.usesWhole;
      }
      grew ||=
        touched.fields.size + touched.names.size !== before || touched.usesWhole !== wasWhole;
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

export const restored = (
  { gives }: Touched,
  value: Shape,
  handed: readonly { readonly kept: readonly (readonly [string, Shape])[] }[],
): Shape => (gives === undefined ? value : withParts(value, handed[gives]!.kept));
