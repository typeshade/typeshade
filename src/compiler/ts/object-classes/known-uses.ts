import type { Node } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { cellIndexName } from '../function-values/cells/index-names.js';
import type { StructLookup } from '../optional/values.js';
import { TAG_FIELD } from '../tagged/hierarchy.js';
import { placeOf } from './lowered-places.js';

export interface Named {
  readonly f: FuncDecl;
  readonly name: string;
}

export interface Lowered {
  readonly funcs: ReadonlyMap<string, FuncDecl>;
  readonly structs: StructLookup;
  readonly captures: ReadonlyMap<string, ReadonlyMap<string, readonly Named[]>>;
  readonly ownCell?: Node | undefined;
}

export type Use = { readonly at: number; readonly loop: number } & (
  | { readonly kind: 'number' }
  | { readonly kind: 'declared'; readonly value: Expr | undefined }
  | { readonly kind: 'filled'; readonly value: Expr }
  | { readonly kind: 'handed'; readonly to: Named; readonly isResultDropped: boolean }
  | { readonly kind: 'captured'; readonly by: readonly Named[] }
  | { readonly kind: 'returned' }
  | { readonly kind: 'not understood' }
);

type Kind = Use extends infer U ? (U extends Use ? Omit<U, 'at' | 'loop'> : never) : never;

export const isStructOrArray = (t: ShaderType): boolean =>
  t.kind === 'struct' || t.kind === 'array';

const isPlace = (e: Expr): boolean =>
  e.op === 'member' || e.op === 'index' || e.op === 'varref' || e.op === 'param';

export function captureOf(
  struct: string,
  field: string,
  { structs, captures }: Lowered,
): readonly Named[] | undefined {
  const own = captures.get(struct)?.get(field);
  if (own !== undefined) return own;
  if (structs(struct)?.fields.some((f) => f.name === TAG_FIELD) !== true) return undefined;
  for (const [literal, fields] of captures)
    for (const [name, methods] of fields) if (field === `${literal}_${name}`) return methods;
  return undefined;
}

export function usesOf({ f, name }: Named, lowered: Lowered): readonly Use[] {
  const uses: Use[] = [];
  let at = 0;
  let loop = 0;
  const note = (use: Kind): void => void uses.push({ ...use, at, loop } as Use);
  const isRooted = (e: Expr): boolean => isPlace(e) && placeOf(e).root === name;
  const indexes = (e: Expr): void => {
    if (e.op === 'index') value(e.idx);
    if (e.op === 'member' || e.op === 'index') indexes(e.base);
    else if (!isPlace(e)) value(e);
  };
  const place = (e: Expr): void => {
    indexes(e);
    if (!isRooted(e)) return;
    const isCopyInLiteral =
      e.op === 'member' &&
      e.base.type.kind === 'struct' &&
      captureOf(e.base.type.name, e.field, lowered) !== undefined;
    note({ kind: isStructOrArray(e.type) && !isCopyInLiteral ? 'not understood' : 'number' });
  };
  let dropped: Expr | undefined;
  const argument = (call: Expr & { readonly op: 'call' }, a: Expr, i: number): void => {
    if (!isRooted(a) || !isStructOrArray(a.type)) return value(a);
    indexes(a);
    const callee = lowered.funcs.get(call.fn);
    const param = callee?.params[i];
    if (callee === undefined || param === undefined || callee.body.length === 0)
      return note({ kind: 'not understood' });
    const to = { f: callee, name: param.name };
    note({ kind: 'handed', to, isResultDropped: call === dropped });
  };
  const field = (struct: string, a: Expr, i: number): void => {
    const by = captureOf(struct, lowered.structs(struct)?.fields[i]?.name ?? '', lowered);
    const isCell = a.op === 'varref' && a.name === cellIndexName(name);
    const isObject = isRooted(a) && isStructOrArray(a.type);
    if (by === undefined || (!isObject && !isCell)) return value(a);
    indexes(a);
    note(by.length === 0 ? { kind: 'not understood' } : { kind: 'captured', by });
  };
  const value = (e: Expr): void => {
    const { type } = e;
    if (isPlace(e)) place(e);
    else if (e.op === 'call') e.args.forEach((a, i) => argument(e, a, i));
    else if (e.op === 'construct' && type.kind === 'struct')
      e.args.forEach((a, i) => field(type.name, a, i));
    else
      mapChildren(e, (c) => {
        value(c);
        return c;
      });
  };
  const store = (target: Expr, expr: Expr): void => {
    indexes(target);
    value(expr);
    if (isRooted(target))
      note(isStructOrArray(target.type) ? { kind: 'filled', value: expr } : { kind: 'number' });
  };
  const statement = (s: Stmt): void => {
    at += 1;
    const outer = loop;
    if (s.s === 'raw' || s.s === 'placeholder') note({ kind: 'not understood' });
    else if (s.s === 'assign' || s.s === 'assignOp') store(s.target, s.expr);
    else if (s.s === 'return' && s.expr !== undefined && isRooted(s.expr)) {
      indexes(s.expr);
      note({ kind: isStructOrArray(s.expr.type) ? 'returned' : 'number' });
    } else {
      if (s.s === 'call') dropped = s.expr;
      if (s.s === 'for') loop = at;
      eachStmtExpr(s, value, statement);
      loop = outer;
      if ((s.s === 'let' || s.s === 'var') && s.name === name)
        note({ kind: 'declared', value: s.s === 'let' ? s.expr : s.init });
    }
  };
  f.body.forEach(statement);
  return uses;
}
