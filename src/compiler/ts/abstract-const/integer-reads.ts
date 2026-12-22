import ts from 'typescript';
import type { AbstractConst, IntegerRead } from './types.js';

const inLiteralMember = (read: IntegerRead): boolean =>
  ts.findAncestor(read.node, (n) => ts.isObjectLiteralElement(n) && ts.isFunctionLike(n)) !==
  undefined;

export function shareIntegerReads(
  into: AbstractConst | undefined,
  from: AbstractConst | undefined,
  seen = new Set<AbstractConst>(),
): void {
  if (into === undefined || from === undefined || seen.has(into)) return;
  seen.add(into);
  if (into.integerReads !== from.integerReads) {
    into.integerReads.push(...from.integerReads.filter(inLiteralMember));
    from.integerReads = into.integerReads;
  }
  for (const [i, source] of into.sources.entries())
    shareIntegerReads(source, from.sources[i], seen);
}
