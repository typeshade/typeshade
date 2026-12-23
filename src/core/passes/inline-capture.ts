import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { eachBodyExpr } from './opt/sroa/blocks.js';
import { collectLocals } from './opt/expr-utils.js';

function declaredIn(f: FuncDecl): Set<string> {
  const names = new Set(f.params.map((p) => p.name));
  collectLocals(f.body, names);
  return names;
}

export function freeNames(f: FuncDecl): ReadonlySet<string> {
  const own = declaredIn(f);
  const free = new Set<string>();
  eachBodyExpr(f.body, (e) => {
    if (e.op === 'call') free.add(e.fn);
    else if ('name' in e && !own.has(e.name)) free.add(e.name);
  });
  return free;
}

export function hidesAny(f: FuncDecl, names: ReadonlySet<string>): boolean {
  const declared = declaredIn(f);
  return [...names].some((n) => declared.has(n));
}

export function hiddenAtACall(m: ModuleDecl, callee: FuncDecl): boolean {
  const free = freeNames(callee);
  return m.funcs.some((f) => {
    if (f === callee || !hidesAny(f, free)) return false;
    let calls = false;
    eachBodyExpr(f.body, (e) => {
      if (e.op === 'call' && e.fn === callee.name) calls = true;
    });
    return calls;
  });
}
