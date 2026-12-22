import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import { namesVisibleIn } from '../../../core/passes/fresh-names.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils.js';
import type { Fn } from './writes.js';

export function localsOf(f: FuncDecl): ReadonlySet<string> {
  const locals = new Set<string>(f.params.filter((p) => p.mode !== 'inout').map((p) => p.name));
  collectLocals(f.body, locals);
  return locals;
}

export function passStateOf(
  m: ModuleDecl,
  f: FuncDecl,
  shared: Pick<Fn, 'writes' | 'byName' | 'replaced' | 'built' | 'sourceFile' | 'diagnostics'>,
  runStatement: Fn['runStatement'],
): Fn {
  return {
    ...shared,
    locals: localsOf(f),
    taken: namesVisibleIn(m, f),
    next: 0,
    callCache: new WeakMap(),
    writeCache: new WeakMap(),
    done: new WeakMap(),
    pending: new Map(),
    runStatement,
  };
}
