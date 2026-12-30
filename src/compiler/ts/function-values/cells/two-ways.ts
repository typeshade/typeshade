// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { movedTempOf, runsFirst } from '../../sequence/moved.js';
import { isValueType } from '../../object-type.js';
import { calledFunction } from './called.js';
import { cellKinds, isCellMaker } from './registry.js';
import { captureCountOf } from './requests.js';

type Call = Extract<Expr, { op: 'call' }>;

interface Body {
  readonly touched: Set<string>;
  readonly written: Set<string>;
  readonly calls: Call[];
  readonly moved: Map<string, Expr[]>;
  readonly blockOf: Map<string | Expr, Stmt>;
  readonly chosen: Set<Expr>;
}

function cellIn(arrays: ReadonlySet<string>, e: Expr): string | undefined {
  let at = e;
  while (at.op === 'member' || at.op === 'index') at = at.base;
  return at.op === 'varref' && arrays.has(at.name) ? at.name : undefined;
}

function valuesOf(s: Stmt): Expr[] {
  const values: Expr[] = [];
  const walk = (inner: Stmt): void => eachStmtExpr(inner, (e) => values.push(e), walk);
  walk(s);
  return values;
}

function callsRunBeside(call: Call, at: number, e: Expr, body: Body): Call[] {
  const calls: Call[] = [];
  const isReadAtOnce = isValueType(call.args[at]!.type);
  const seen = new Set(runsFirst(call));
  const visit = (name: string): void => {
    if (!isReadAtOnce || body.chosen.has(call) || seen.has(name)) return;
    if (body.blockOf.get(name) !== body.blockOf.get(call)) return;
    seen.add(name);
    body.moved.get(name)?.forEach(walk);
  };
  const walk = (value: Expr): void =>
    eachExpr(value, (x) => {
      runsFirst(x).forEach(visit);
      if (x.op === 'varref') visit(x.name);
      if (x.op === 'call' && calledFunction(x) !== undefined) calls.push(x);
    });
  walk(e);
  return calls;
}

function bodyOf(
  f: FuncDecl,
  funcs: ReadonlyMap<string, FuncDecl>,
  cellOf: (e: Expr) => string | undefined,
): Body {
  const body: Body = {
    touched: new Set(),
    written: new Set(),
    calls: [],
    moved: new Map(),
    blockOf: new Map(),
    chosen: new Set(),
  };
  if (isCellMaker(f.name)) return body;
  const read = (e: Expr, block: Stmt | undefined): void =>
    eachExpr(e, (x) => {
      const cell = cellOf(x);
      if (cell !== undefined) body.touched.add(cell);
      if (x.op === 'matchExpr')
        for (const arm of [...x.cases.map(([, value]) => value), x.default])
          eachExpr(arm, (inner) => body.chosen.add(inner));
      if (x.op !== 'call' || calledFunction(x) === undefined) return;
      body.calls.push(x);
      if (block !== undefined) body.blockOf.set(x, block);
      x.args.forEach((a, i) => {
        const passed = cellOf(a);
        if (passed !== undefined && funcs.get(x.fn)?.params[i]?.mode === 'inout')
          body.written.add(passed);
      });
    });
  const walk = (s: Stmt, block?: Stmt): void => {
    if (s.s === 'assign' || s.s === 'assignOp') {
      const cell = cellOf(s.target);
      if (cell !== undefined) body.written.add(cell);
    }
    const name = movedTempOf(s);
    if (name !== undefined) {
      body.moved.set(name, [...(body.moved.get(name) ?? []), ...valuesOf(s)]);
      if (block !== undefined) body.blockOf.set(name, block);
    }
    eachStmtExpr(
      s,
      (e) => read(e, block),
      (inner) => walk(inner, s),
    );
  };
  f.body.forEach((s) => walk(s));
  return body;
}

export interface TwoWays {
  readonly caller: string;
  readonly callee: string;
}

export function reachedTwoWays(all: readonly FuncDecl[]): TwoWays | undefined {
  const arrays = new Set(cellKinds().map((k) => k.arrayName));
  const cellOf = (e: Expr): string | undefined => cellIn(arrays, e);
  const funcs = new Map(all.map((f) => [f.name, f]));
  const bodies = new Map(all.map((f) => [f.name, bodyOf(f, funcs, cellOf)]));
  const reached = new Map<string, Body>();
  const reach = (name: string): Body => {
    let out = reached.get(name);
    if (out !== undefined) return out;
    reached.set(
      name,
      (out = {
        touched: new Set(),
        written: new Set(),
        calls: [],
        moved: new Map(),
        blockOf: new Map(),
        chosen: new Set(),
      }),
    );
    const seen = new Set<string>();
    const waiting = [name];
    for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
      const body = bodies.get(at);
      if (body === undefined || seen.has(at)) continue;
      seen.add(at);
      for (const cell of body.touched) out.touched.add(cell);
      for (const cell of body.written) out.written.add(cell);
      waiting.push(...body.calls.map((c) => c.fn));
    }
    return out;
  };
  const writes = (x: Call, cell: string): boolean =>
    reach(x.fn).written.has(cell) ||
    x.args.some((a, i) => cellOf(a) === cell && funcs.get(x.fn)?.params[i]?.mode === 'inout');
  const sibling = (call: Call, at: number, cell: string, body: Body): boolean =>
    call.args.some(
      (a, i) => i !== at && callsRunBeside(call, at, a, body).some((x) => writes(x, cell)),
    );
  for (const [caller, body] of bodies) {
    for (const call of body.calls) {
      const callee = funcs.get(call.fn);
      if (callee === undefined || isCellMaker(call.fn)) continue;
      for (const [i, a] of call.args.entries()) {
        const cell = cellOf(a);
        const param = callee.params[i];
        if (cell === undefined || param === undefined) continue;
        const inside = reach(call.fn);
        const twice =
          param.mode === 'inout'
            ? inside.touched.has(cell)
            : (!isValueType(a.type) || i < captureCountOf(call.fn)) &&
              (inside.written.has(cell) || sibling(call, i, cell, body));
        if (twice) return { caller, callee: call.fn };
      }
    }
  }
  return undefined;
}
