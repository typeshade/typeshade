// Implements: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { isValueType } from '../captured.js';
import { isWritten, writtenObjects, type Structs } from './objects.js';
import { LITERAL_METHOD, type SharedCapture } from './requests.js';

function reachedFrom(name: string, funcs: ReadonlyMap<string, FuncDecl>): FuncDecl[] {
  const seen = new Set<string>();
  const waiting = [name];
  for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
    const f = funcs.get(at);
    if (f === undefined || seen.has(at)) continue;
    seen.add(at);
    const walk = (s: Stmt): void =>
      eachStmtExpr(
        s,
        (e) =>
          eachExpr(e, (x) => {
            if (x.op === 'call') waiting.push(x.fn);
          }),
        walk,
      );
    f.body.forEach(walk);
  }
  return [...seen].map((fn) => funcs.get(fn)!);
}

function assignsAnObject(f: FuncDecl): boolean {
  let out = false;
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' && !isValueType(s.expr.type)) out = true;
    eachStmtExpr(s, () => {}, walk);
  };
  f.body.forEach(walk);
  return out;
}

export function stillWhileHeld(
  capture: SharedCapture,
  funcs: ReadonlyMap<string, FuncDecl>,
  structs: Structs,
  capturing: ReadonlySet<string>,
): boolean {
  const owner = funcs.get(capture.owner);
  if (capture.shown !== LITERAL_METHOD || owner === undefined) return false;
  if (owner.ret.kind !== 'void' && !isValueType(owner.ret)) return false;
  const running = reachedFrom(capture.owner, funcs);
  if (running.some(assignsAnObject)) return false;
  return !isWritten(capture.type, writtenObjects(running, capturing), structs);
}
