import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import { namesVisibleIn } from '../../../core/passes/fresh-names.js';
import { assertKnownEffects } from './known-effects.js';
import { namesOfItsOwn } from './own-names.js';
import type { Fn } from './writes.js';

export function passStateOf(
  m: ModuleDecl,
  f: FuncDecl,
  shared: Pick<Fn, 'writes' | 'byName' | 'objects' | 'built' | 'sourceFile' | 'diagnostics'>,
  runStatement: Fn['runStatement'],
): Fn {
  if (!shared.diagnostics.some((d) => d.category === 'error')) assertKnownEffects(f, shared.byName);
  return {
    ...shared,
    self: f,
    locals: namesOfItsOwn(f, m),
    taken: namesVisibleIn(m, f),
    next: 0,
    callCache: new WeakMap(),
    writeCache: new WeakMap(),
    done: new WeakMap(),
    pending: new Map(),
    runStatement,
  };
}
