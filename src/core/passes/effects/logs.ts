import type { Expr, FuncDecl } from '../../ir/index.js';
import { isConsoleCall } from '../../ir/console-calls.js';
import type { FnWrites, WriteFacts } from '../effects.js';

const loggingOf = new WeakMap<FnWrites, ReadonlySet<string>>();

export function recordFunctionsThatLog(
  writes: FnWrites,
  facts: ReadonlyMap<FuncDecl, WriteFacts>,
): void {
  const found = new Set<string>();
  let before = -1;
  while (found.size !== before) {
    before = found.size;
    for (const [f, { calls }] of facts)
      if (calls.some((x) => isConsoleCall(x) || found.has(x.fn))) found.add(f.name);
  }
  loggingOf.set(writes, found);
}

export const functionLogs = (name: string, writes: FnWrites): boolean =>
  loggingOf.get(writes)?.has(name) === true;

export const callLogs = (x: Expr & { op: 'call' }, writes: FnWrites): boolean =>
  isConsoleCall(x) || functionLogs(x.fn, writes);
