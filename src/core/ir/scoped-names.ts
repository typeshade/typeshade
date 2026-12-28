// Implements: Rule 3.2
import type { FuncDecl } from './nodes.js';
import type { SourceSpan } from './span.js';

export interface ScopedName {
  readonly source: string;
  readonly ir?: string | undefined;
  readonly span: SourceSpan;
  readonly nameSpan?: SourceSpan | undefined;
  readonly param?: true | undefined;
}

const SCOPED_NAMES = Symbol('typeshade.scopedNames');
type WithScopedNames = FuncDecl & { [SCOPED_NAMES]?: readonly ScopedName[] };

export function setScopedNames(decl: FuncDecl, names: readonly ScopedName[]): void {
  (decl as WithScopedNames)[SCOPED_NAMES] = names;
}

export function scopedNamesOf(decl: FuncDecl): readonly ScopedName[] | undefined {
  return (decl as WithScopedNames)[SCOPED_NAMES];
}

export function allScopedNames(decls: readonly FuncDecl[]): ScopedName[] {
  return decls.flatMap((f) => scopedNamesOf(f) ?? []);
}
