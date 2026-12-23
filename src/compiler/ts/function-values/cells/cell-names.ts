// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { compilerStruct } from '../../../../core/ir/compiler-structs.js';
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { mapChildren, mapStmtExpr } from '../../../../core/ir/visit.js';
import { freeName, namesIn } from './index-names.js';
import type { CellKind } from './registry.js';

const UNWRITABLE = /^#(\w+):(.*)$/;

export function shownCellName(name: string): string {
  const [, role, key] = UNWRITABLE.exec(name) ?? [];
  return role === undefined ? name : `${role}_${key!.replace(/[^A-Za-z0-9]+/g, '_')}`;
}

export interface NamedCells {
  readonly funcs: FuncDecl[];
  readonly kinds: CellKind[];
}

export function nameCells(
  funcs: readonly FuncDecl[],
  kinds: readonly CellKind[],
  declared: Iterable<string>,
): NamedCells {
  const taken = new Set([...declared, ...funcs.flatMap((f) => [f.name, ...namesIn(f)])]);
  const given = new Map(
    kinds
      .flatMap((k) => [k.arrayName, k.topName, k.makeName, ...(k.box ? [k.box.name] : [])])
      .map((name) => [name, freeName(shownCellName(name), taken)]),
  );
  const named = (name: string): string => given.get(name) ?? name;
  const typed = <T extends ShaderType>(type: T): T => {
    if (type.kind === 'struct' && given.has(type.name)) return { ...type, name: named(type.name) };
    if (type.kind !== 'array') return type;
    const elem = typed(type.elem);
    return elem === type.elem ? type : { ...type, elem };
  };
  const expr = (e: Expr): Expr => {
    const inner = mapChildren(e, expr);
    const type = typed(inner.type);
    if (inner.op === 'call' && given.has(inner.fn)) return { ...inner, type, fn: named(inner.fn) };
    if (inner.op === 'varref' && given.has(inner.name))
      return { ...inner, type, name: named(inner.name) };
    return type === inner.type ? inner : ({ ...inner, type } as Expr);
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, expr, stmt);
  const written = (f: FuncDecl): FuncDecl => ({
    ...f,
    name: named(f.name),
    body: f.body.map(stmt),
  });
  return {
    funcs: funcs.map(written),
    kinds: kinds.map((k) => ({
      ...k,
      array: typed(k.array),
      arrayName: named(k.arrayName),
      topName: named(k.topName),
      makeName: named(k.makeName),
      helper: written(k.helper),
      ...(k.box ? { box: compilerStruct({ ...k.box, name: named(k.box.name) }) } : {}),
    })),
  };
}
