// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { isValueType } from '../captured.js';
import { calledFunction } from './called.js';
import { cellKinds, isCellMaker } from './registry.js';
import { captureCountOf } from './requests.js';

interface Body {
  readonly touched: Set<string>;
  readonly written: Set<string>;
  readonly calls: { readonly fn: string; readonly args: readonly Expr[] }[];
}

function cellIn(arrays: ReadonlySet<string>, e: Expr): string | undefined {
  let at = e;
  while (at.op === 'member' || at.op === 'index') at = at.base;
  return at.op === 'varref' && arrays.has(at.name) ? at.name : undefined;
}

function bodyOf(
  f: FuncDecl,
  funcs: ReadonlyMap<string, FuncDecl>,
  cellOf: (e: Expr) => string | undefined,
): Body {
  const body: Body = { touched: new Set(), written: new Set(), calls: [] };
  if (isCellMaker(f.name)) return body;
  const read = (e: Expr): void =>
    eachExpr(e, (x) => {
      const cell = cellOf(x);
      if (cell !== undefined) body.touched.add(cell);
      if (x.op !== 'call' || calledFunction(x) === undefined) return;
      body.calls.push(x);
      x.args.forEach((a, i) => {
        const passed = cellOf(a);
        if (passed !== undefined && funcs.get(x.fn)?.params[i]?.mode === 'inout')
          body.written.add(passed);
      });
    });
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' || s.s === 'assignOp') {
      const cell = cellOf(s.target);
      if (cell !== undefined) body.written.add(cell);
    }
    eachStmtExpr(s, read, walk);
  };
  f.body.forEach(walk);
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
    reached.set(name, (out = { touched: new Set(), written: new Set(), calls: [] }));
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
  const writes = (x: Extract<Expr, { op: 'call' }>, cell: string): boolean =>
    reach(x.fn).written.has(cell) ||
    x.args.some((a, i) => cellOf(a) === cell && funcs.get(x.fn)?.params[i]?.mode === 'inout');
  const sibling = (args: readonly Expr[], at: number, cell: string): boolean =>
    args.some((a, i) => {
      let found = false;
      if (i !== at)
        eachExpr(a, (x) => {
          if (x.op === 'call' && calledFunction(x) !== undefined && writes(x, cell)) found = true;
        });
      return found;
    });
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
              (inside.written.has(cell) || sibling(call.args, i, cell));
        if (twice) return { caller, callee: call.fn };
      }
    }
  }
  return undefined;
}
