import type { Expr, ModuleDecl } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { collectFnRefs, emptyRefSet, typeStructNames } from '../ir/collect-refs.js';
import { bodyHasRaw } from './opt/dce.js';

export const isReadOutside = (m: ModuleDecl): boolean =>
  !m.funcs.some((f) => stageOf(f) !== undefined) ||
  (m.externs ?? []).length > 0 ||
  m.funcs.some((f) => bodyHasRaw(f.body));

const attributesOf = (m: ModuleDecl): string[] =>
  [
    ...m.funcs.flatMap((f) => [...(f.attrs ?? []), f.retAttr, ...f.params.map((p) => p.attr)]),
    ...m.structs.flatMap((s) => s.fields.map((field) => field.attr)),
  ].filter((attr) => attr !== undefined);

const NAME = /[\p{ID_Start}_$][\p{ID_Continue}$]*/gu;

export const attributeNames = (m: ModuleDecl): string[] =>
  attributesOf(m).flatMap((attr) => [...attr.matchAll(NAME)].map(([name]) => name));

export function dropUnreadConstants(m: ModuleDecl): ModuleDecl {
  if (m.consts.length === 0 || isReadOutside(m)) return m;
  const constants = new Map(m.consts.map((c) => [c.name, c]));
  const read = new Set<string>();
  const readName = (name: string): void => {
    if (read.has(name)) return;
    read.add(name);
    const value = constants.get(name)?.valueExpr;
    if (value !== undefined) visit(value);
  };
  const visit = (e: Expr): void =>
    eachExpr(e, (part) => {
      if (part.op === 'constref' || part.op === 'varref') readName(part.name);
    });
  for (const name of attributeNames(m)) readName(name);
  for (const f of m.funcs) for (const s of f.body) eachStmtExpr(s, visit);
  for (const v of m.vars ?? []) if (v.init !== undefined) visit(v.init);
  const consts = m.consts.filter((c) => read.has(c.name));
  return consts.length === m.consts.length ? m : { ...m, consts };
}

export function dropUnreadStructs(m: ModuleDecl): ModuleDecl {
  if (m.structs.length === 0 || isReadOutside(m)) return m;
  const refs = emptyRefSet();
  for (const f of m.funcs) collectFnRefs(f, refs);
  const read = refs.structs;
  const visit = (e: Expr | undefined): void => {
    if (e !== undefined) eachExpr(e, (part) => typeStructNames(part.type, read));
  };
  for (const d of [...m.bindings, ...(m.vars ?? [])]) typeStructNames(d.type, read);
  for (const c of m.consts) visit(c.valueExpr);
  for (const v of m.vars ?? []) visit(v.init);
  const byName = new Map(m.structs.map((s) => [s.name, s]));
  for (const name of read)
    for (const f of byName.get(name)?.fields ?? []) typeStructNames(f.type, read);
  const structs = m.structs.filter((s) => read.has(s.name));
  return structs.length === m.structs.length ? m : { ...m, structs };
}
