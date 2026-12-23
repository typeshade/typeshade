import type { Expr, ExternFnDecl, ExternVarDecl, ModuleDecl } from './nodes.js';

export type ExternDecl = ExternVarDecl | ExternFnDecl;

export const isExternFn = (x: ExternDecl): x is ExternFnDecl => 'kind' in x;

export const externFnsOf = (m: ModuleDecl): readonly ExternFnDecl[] =>
  (m.externs ?? []).filter(isExternFn);

export const externVarsOf = (m: ModuleDecl): readonly ExternVarDecl[] =>
  (m.externs ?? []).filter((x): x is ExternVarDecl => !isExternFn(x));

export const isHostCall = (
  e: Expr,
  hostFns: ReadonlySet<string>,
): e is Expr & { readonly op: 'call'; readonly host: true } =>
  e.op === 'call' && e.host === true && hostFns.has(e.fn);

export const hostNames = (m: ModuleDecl): ReadonlySet<string> =>
  new Set(externFnsOf(m).map((f) => f.name));
