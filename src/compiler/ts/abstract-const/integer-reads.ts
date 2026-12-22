import type ts from 'typescript';
import type { AbstractConst } from './types.js';

export function takeIntegerReads(
  into: AbstractConst | undefined,
  from: AbstractConst | undefined,
  within: ts.Node,
): void {
  if (into === undefined || from === undefined || into === from) return;
  const inside = from.integerReads.filter(
    (r) => r.node.pos >= within.pos && r.node.end <= within.end,
  );
  for (const read of inside) {
    if (!into.integerReads.some((r) => r.node === read.node)) into.integerReads.push(read);
  }
  for (const [i, source] of into.sources.entries()) {
    takeIntegerReads(source, from.sources[i], within);
  }
}
