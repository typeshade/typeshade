// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { chosenHandle } from './canonical-handles/mark.js';
import type { Expr, FuncDecl, Stmt, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import {
  holdsHandle,
  isMemoryName,
  structsWithHandles,
} from '../../../core/passes/caller-memory.js';
import { HandleRoots, type HandleName } from './canonical-handles/resolve.js';
import { bodyHasRaw } from '../../../core/passes/opt/expr-utils/statements.js';
import { mapBlock } from '../../../core/passes/kernel-lower-ir/walk.js';

interface CanonicalBody {
  readonly body: readonly Stmt[];
  readonly names: ReadonlyMap<string, string>;
}

interface Structs {
  readonly byName: ReadonlyMap<string, StructDecl>;
  readonly holders: ReadonlySet<string>;
}

const structTable = (structs: readonly StructDecl[]): Structs => ({
  byName: new Map(structs.map((s) => [s.name, s])),
  holders: structsWithHandles(structs),
});

function namesIn(body: readonly Stmt[]): Set<string> {
  const out = new Set<string>();
  const visit = (s: Stmt): void => {
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'varref') out.add(x.name);
        }),
      visit,
    );
  };
  body.forEach(visit);
  return out;
}

function hasHandleLocal(f: FuncDecl, holds: (t: ShaderType) => boolean): boolean {
  let found = false;
  const visit = (s: Stmt): void => {
    if (s.s === 'let') found ||= holds(s.expr.type);
    if (s.s === 'var') found ||= holds(s.type);
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          found ||= x.op !== 'varref' && x.op !== 'param' && x.op !== 'constref' && holds(x.type);
        }),
      visit,
    );
  };
  f.body.forEach(visit);
  return found;
}

function canonicalBody(f: FuncDecl, structs: Structs): CanonicalBody | undefined {
  const holds = (t: ShaderType): boolean => isMemoryName(t) || holdsHandle(t, structs.holders);
  if (bodyHasRaw(f.body) || !hasHandleLocal(f, holds)) return undefined;
  const fieldsOf = (t: ShaderType): string[] | undefined =>
    t.kind === 'struct' ? structs.byName.get(t.name)?.fields.map((x) => x.name) : undefined;
  const roots = new HandleRoots(f, fieldsOf);
  const names = new Map<string, string>();
  const known = new Map<string, HandleName | undefined>();
  const rootOf = (local: Expr & { op: 'varref' }): HandleName | undefined => {
    if (!known.has(local.name)) known.set(local.name, roots.rootOf(local));
    return known.get(local.name);
  };
  const read = (e: Expr): Expr => {
    if (!isMemoryName(e.type)) return mapChildren(e, read);
    const isLocal = e.op === 'varref' && roots.isLocal(e.name);
    if ((e.op === 'varref' || e.op === 'param' || e.op === 'constref') && !isLocal) return e;
    const root = isLocal ? rootOf(e) : roots.rootOf(e);
    if (root === undefined) return isLocal ? chosenHandle(e) : mapChildren(e, read);
    return isLocal ? ({ ...e, op: root.op, name: root.name } as HandleName) : root;
  };
  const drop = (name: string, type: ShaderType): Stmt[] | undefined => {
    if (!isMemoryName(type)) return undefined;
    const root = rootOf({ op: 'varref', type, name });
    if (root === undefined) return undefined;
    names.set(name, root.name);
    return [];
  };
  const kept = mapBlock(f.body, (s) => {
    if (s.s === 'let') return drop(s.name, s.expr.type);
    if (s.s === 'var') return drop(s.name, s.type);
    return s.s === 'assign' && s.target.op === 'varref'
      ? drop(s.target.name, s.target.type)
      : undefined;
  });
  const mapped = kept.map(function rewrite(s: Stmt): Stmt {
    return mapStmtExpr(s, read, rewrite);
  });
  const used = namesIn(mapped);
  const body = mapBlock(mapped, (s) => {
    const isSpent =
      s.s === 'let' &&
      s.expr.op === 'construct' &&
      holdsHandle(s.expr.type, structs.holders) &&
      !used.has(s.name) &&
      s.expr.args.every((a) => a.op === 'varref' || a.op === 'param' || a.op === 'constref');
    return isSpent ? [] : undefined;
  });
  return { body, names };
}

function calledIn(funcs: readonly FuncDecl[]): Set<string> {
  const out = new Set<string>();
  const visit = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call') out.add(x.fn);
        }),
      visit,
    );
  for (const f of funcs) f.body.forEach(visit);
  return out;
}

export function canonicalHandles(
  funcs: FuncDecl[],
  structs: readonly StructDecl[],
  onNames: (f: FuncDecl, names: ReadonlyMap<string, string>) => void,
): void {
  const table = structTable(structs);
  for (const f of funcs) {
    const next = canonicalBody(f, table);
    if (next === undefined) continue;
    (f as { body: readonly Stmt[] }).body = next.body;
    if (next.names.size > 0) onNames(f, next.names);
  }
  const called = calledIn(funcs);
  for (const f of [...funcs])
    if (isMemoryName(f.ret) && !called.has(f.name)) funcs.splice(funcs.indexOf(f), 1);
}
