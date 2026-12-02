import type { Expr } from '../nodes.js';
import type { SourceSpan } from '../span.js';

export type CheckStmt = {
  readonly s: 'check';
  readonly fail: Expr;
  readonly code: 1 | 2;
  readonly site: number;
  readonly detail?: {
    readonly tag: Expr;
    readonly classes: readonly string[];
    readonly expected: string;
  };
  readonly span?: SourceSpan;
};
