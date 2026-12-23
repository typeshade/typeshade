import type { Stmt } from '../../../core/ir/nodes.js';
import { movedTempOf } from './moved.js';
import { runMoved } from './run-moved.js';
import type { Fn } from './writes.js';

export function runRemaining(run: readonly Stmt[], out: Stmt[], fn: Fn): void {
  const names = run.map(movedTempOf);
  const unread = names.filter(
    (name) => name !== undefined && fn.pending.get(name)?.referenced === false,
  );
  runMoved([...unread, ...names], out, fn);
}
