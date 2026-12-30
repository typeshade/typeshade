import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import { structsWithHandles } from '../../../core/passes/caller-memory.js';
import { fnWrites } from '../../../core/passes/effects.js';
import { namesVisibleIn } from '../../../core/passes/fresh-names.js';
import { handleVariablesOf } from '../../../core/passes/handle-variables.js';
import { ObjectWrites } from './object-writes.js';
import { namesOfItsOwn } from './own-names.js';
import { functionsSeenOutside } from './seen-outside.js';
import { functionsThatMayWriteAnything } from './unknown-effects.js';
import type { Fn } from './writes.js';

type Facts = Pick<Fn, 'writes' | 'unknown' | 'seen' | 'byName' | 'holders' | 'objects'>;

export function factsOf(m: ModuleDecl): Facts {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  return {
    writes: fnWrites(m),
    unknown: functionsThatMayWriteAnything(byName),
    seen: functionsSeenOutside(byName),
    byName,
    holders: structsWithHandles(m.structs),
    objects: new ObjectWrites(m.funcs),
  };
}

export function passStateOf(
  m: ModuleDecl,
  f: FuncDecl,
  shared: Facts & Pick<Fn, 'built' | 'sourceFile' | 'diagnostics'>,
  runStatement: Fn['runStatement'],
): Fn {
  return {
    ...shared,
    self: f,
    locals: namesOfItsOwn(f, m),
    handleVariables: handleVariablesOf(f),
    taken: namesVisibleIn(m, f),
    next: 0,
    callCache: new WeakMap(),
    writeCache: new WeakMap(),
    effectCache: new WeakMap(),
    done: new WeakMap(),
    pending: new Map(),
    runStatement,
  };
}
