// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt, StructDecl } from '../../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../../core/ir/types.js';
import { eachStmtExpr, mapChildren } from '../../../../core/ir/visit.js';
import { isHandle } from '../../../../core/passes/caller-memory.js';
import { classFunctionOf } from '../../lower/class-methods/model.js';
import { optionalInner } from '../../optional/registry.js';
import { isValueType } from '../../object-type.js';
import { calledFunction } from './called.js';
import { SELF } from '../../receiver-name.js';

export type Structs = ReadonlyMap<string, StructDecl>;

export function reachedObjects(
  type: ShaderType,
  structs: Structs,
  out: Set<string> = new Set(),
): Set<string> {
  if (isValueType(type)) return out;
  const inner = optionalInner(type);
  if (inner !== undefined) return reachedObjects(inner, structs, out);
  const key = typeKey(type);
  if (out.has(key)) return out;
  out.add(key);
  if (type.kind === 'array') reachedObjects(type.elem, structs, out);
  if (type.kind === 'struct') {
    for (const field of structs.get(type.name)?.fields ?? [])
      reachedObjects(field.type, structs, out);
  }
  return out;
}

export function rootName(e: Expr): string | undefined {
  let at = e;
  while (at.op === 'member' || at.op === 'index') at = at.base;
  return at.op === 'varref' || at.op === 'param' ? at.name : undefined;
}

function staysInside(f: FuncDecl): boolean {
  let out = true;
  const read = (e: Expr): void => {
    if (e.op === 'varref' && e.name === SELF) out = false;
    else if (e.op === 'member' || e.op === 'index') {
      if (rootName(e) !== SELF) read(e.base);
      if (e.op === 'index') read(e.idx);
    } else
      mapChildren(e, (child) => {
        read(child);
        return child;
      });
  };
  const walk = (s: Stmt): void => {
    if (s.s === 'return' && s.expr?.op === 'varref' && s.expr.name === SELF) return;
    eachStmtExpr(s, read, walk);
  };
  f.body.forEach(walk);
  return out;
}

export function writtenObjects(
  funcs: readonly FuncDecl[],
  capturing: ReadonlySet<string>,
  ownOf: (f: FuncDecl) => ReadonlySet<string> = () => new Set(),
): ReadonlySet<string> {
  const out = new Set<string>();
  for (const f of funcs) {
    const building =
      classFunctionOf(f)?.kind === 'ctor' && !capturing.has(f.name) && staysInside(f);
    const own = ownOf(f);
    const walk = (s: Stmt): void => {
      if (s.s === 'assign' || s.s === 'assignOp') {
        if (!own.has(rootName(s.target) ?? '') && !(building && rootName(s.target) === SELF)) {
          for (let at = s.target; at.op === 'member' || at.op === 'index'; at = at.base)
            out.add(typeKey(at.base.type));
        }
      }
      eachStmtExpr(s, () => {}, walk);
    };
    f.body.forEach(walk);
  }
  return out;
}

export function isWritten(
  type: ShaderType,
  written: ReadonlySet<string>,
  structs: Structs,
): boolean {
  return [...reachedObjects(type, structs)].some((key) => written.has(key));
}

const isObject = (type: ShaderType): boolean => !isValueType(type) && !isHandle(type);

export function escapes(
  funcs: ReadonlyMap<string, FuncDecl>,
  fn: string,
  name: string,
  seen: Set<string> = new Set(),
): boolean {
  const f = funcs.get(fn);
  if (f === undefined) return true;
  if (seen.has(`${fn}:${name}`)) return false;
  seen.add(`${fn}:${name}`);
  let out = false;
  const read = (e: Expr, kept: boolean): void => {
    if ((e.op === 'varref' || e.op === 'param') && e.name === name) {
      if (kept && isObject(e.type)) out = true;
      return;
    }
    if (e.op === 'member' || e.op === 'index') {
      read(e.base, kept && isObject(e.type));
      if (e.op === 'index') read(e.idx, true);
      return;
    }
    if (e.op === 'call') {
      e.args.forEach((a, i) => {
        if (rootName(a) !== name || !isObject(a.type)) return read(a, true);
        const param = funcs.get(calledFunction(e) ?? '')?.params[i]?.name;
        if (param === undefined || escapes(funcs, e.fn, param, seen)) out = true;
      });
      return;
    }
    mapChildren(e, (child) => {
      read(child, true);
      return child;
    });
  };
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' || s.s === 'assignOp') {
      read(s.target, false);
      read(s.expr, true);
      return;
    }
    eachStmtExpr(s, (e) => read(e, true), walk);
  };
  f.body.forEach(walk);
  return out;
}
