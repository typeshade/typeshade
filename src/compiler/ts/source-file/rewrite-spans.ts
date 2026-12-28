import { keepInlinedScope } from '../../../core/ir/scoped-names.js';
import type { SourceSpan } from '../../../core/ir/span.js';

export function rewriteSpans(
  roots: readonly object[],
  rewrite: (span: SourceSpan) => SourceSpan,
): void {
  const seen = new WeakSet<object>();
  const visit = (value: unknown): void => {
    if (value === null || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const v of value) visit(v);
      return;
    }
    const o = value as Record<string, unknown>;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if ((k === 'span' || k === 'nameSpan' || k === 'clause') && isSourceSpan(v)) {
        o[k] = keepInlinedScope(v, rewrite(v));
        continue;
      }
      visit(v);
    }
  };
  for (const r of roots) visit(r);
}

const isSourceSpan = (v: unknown): v is SourceSpan =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as SourceSpan).file === 'string' &&
  typeof (v as SourceSpan).start === 'number' &&
  typeof (v as SourceSpan).length === 'number';
