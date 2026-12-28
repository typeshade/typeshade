import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { scopedNamesOf, type ScopedName } from '../../../core/ir/scoped-names.js';
import { sourceSpanOf, type SourceSpan } from '../../../core/ir/span.js';

export function inlinedScopedNames(
  fn: FuncDecl,
  arguments_: ReadonlyMap<string, Expr>,
  locals: ReadonlyMap<string, string>,
): ScopedName[] {
  const own = sourceSpanOf(fn);
  if (own === undefined) return [];
  const moved = (ir: string): string | undefined => {
    const local = locals.get(ir);
    if (local !== undefined) return local;
    const argument = arguments_.get(ir);
    return argument?.op === 'varref' || argument?.op === 'param' ? argument.name : undefined;
  };
  return (scopedNamesOf(fn) ?? [])
    .filter((n) => within(own, n.span))
    .map((n) => ({ ...n, ir: n.ir === undefined ? undefined : moved(n.ir) }));
}

const within = (outer: SourceSpan, inner: SourceSpan): boolean =>
  outer.file === inner.file &&
  outer.start <= inner.start &&
  inner.start + inner.length <= outer.start + outer.length;

export function renameScopedName(names: ScopedName[], from: string, to: string): void {
  names.forEach((n, i) => {
    if (n.ir === from) names[i] = { ...n, ir: to };
  });
}
