// Implements: Rule 3.2
import type { FuncDecl, Stmt } from './nodes.js';
import type { SourceSpan } from './span.js';

export interface ScopedName {
  readonly source: string;
  readonly ir?: string | undefined;
  readonly span: SourceSpan;
  readonly nameSpan?: SourceSpan | undefined;
  readonly clause?: SourceSpan | undefined;
  readonly param?: true | undefined;
}

export interface InlinedScope {
  readonly span: SourceSpan;
  readonly site: { readonly span: SourceSpan };
  readonly parent: InlinedScope | undefined;
  readonly lexical:
    | {
        readonly scope: InlinedScope | undefined;
        readonly site: { readonly span: SourceSpan };
      }
    | undefined;
  readonly names: ScopedName[];
  readonly around: readonly ScopedName[];
  readonly passed: string[];
}

const SCOPED_NAMES = Symbol('typeshade.scopedNames');
const INLINED_SCOPES = Symbol('typeshade.inlinedScopes');
const INLINED = Symbol('typeshade.inlined');
type Decl = FuncDecl & {
  [SCOPED_NAMES]?: readonly ScopedName[];
  [INLINED_SCOPES]?: readonly InlinedScope[];
};
type Marked = { [INLINED]?: InlinedScope };

export function setScopedNames(decl: FuncDecl, names: readonly ScopedName[]): void {
  (decl as Decl)[SCOPED_NAMES] = names;
}

export function scopedNamesOf(decl: FuncDecl): readonly ScopedName[] | undefined {
  return (decl as Decl)[SCOPED_NAMES];
}

export function setInlinedScopes(decl: FuncDecl, scopes: readonly InlinedScope[]): void {
  (decl as Decl)[INLINED_SCOPES] = scopes;
}

export function inlinedScopesOf(decl: FuncDecl): readonly InlinedScope[] {
  return (decl as Decl)[INLINED_SCOPES] ?? [];
}

export function inScope(stmt: Stmt, scope: InlinedScope | undefined): Stmt {
  if (scope === undefined) return stmt;
  const span = stmt.span === undefined ? {} : { span: { ...stmt.span, [INLINED]: scope } };
  const marked: Stmt & Marked = { ...stmt, ...span };
  marked[INLINED] = scope;
  return marked;
}

export function inlinedScopeOf(stmt: Stmt): InlinedScope | undefined {
  return (
    (stmt as Stmt & Marked)[INLINED] ?? (stmt.span as (SourceSpan & Marked) | undefined)?.[INLINED]
  );
}

export function keepInlinedScope(from: SourceSpan, to: SourceSpan): SourceSpan {
  const scope = (from as SourceSpan & Marked)[INLINED];
  return scope === undefined ? to : ({ ...to, [INLINED]: scope } as SourceSpan);
}

export function allScopedNames(decls: readonly FuncDecl[]): ScopedName[] {
  return decls.flatMap((f) => [
    ...(scopedNamesOf(f) ?? []),
    ...inlinedScopesOf(f).flatMap((s) => s.names),
  ]);
}

export function allInlinedScopes(decls: readonly FuncDecl[]): InlinedScope[] {
  return decls.flatMap(inlinedScopesOf);
}
