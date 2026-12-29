// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, ModuleVarDecl, Stmt, StructDecl } from '../../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../../core/ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../../core/ir/visit.js';
import { inTheUnitOf, isReadAtCall, readAtCall } from '../../sequence/moved.js';
import { typeLayout } from '../../../../core/reflect/layout.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { optionalDeclOf, optionalInner } from '../../optional/registry.js';
import { zeroOfInner } from '../../optional/values.js';
import { renamedOf } from '../../host-functions/registry.js';
import { settleCopiedCaptures } from '../../object-classes/copied-captures.js';
import { calledFunction } from './called.js';
import {
  cellKinds,
  cellRead,
  celledIn,
  newCell,
  type CellKind,
  type CelledName,
} from './registry.js';
import { cellIndexName, nameCellIndexes } from './index-names.js';
import { shownCallee } from '../state.js';
import { noteCaptureStores } from './capture-stores.js';
import { nameCells } from './cell-names.js';
import { allocationCounts } from './capacity.js';
import { exportedNames, settleShared } from './checks.js';
import { takeIndexes } from './index-arguments.js';
import type { Indexed } from './by-index.js';
import { CELL_BYTES, tooLarge, twoWays, unbounded } from './refusals.js';
import { reachedTwoWays } from './two-ways.js';

interface Rewrite {
  readonly by: ReadonlyMap<string, CelledName>;
  readonly indexed: Indexed;
  readonly structs: ReadonlyMap<string, StructDecl>;
}

function passedIndex(at: Rewrite, a: Expr, site: Node): Expr {
  if (a.op === 'varref' || a.op === 'param')
    return { op: 'varref', type: u32T, name: cellIndexName(a.name) };
  return newCell(a.type, rewriteExpr(at, a), site);
}

function rewriteExpr(at: Rewrite, e: Expr): Expr {
  const mine = at.indexed.get(calledFunction(e) ?? '');
  if (e.op === 'call' && mine !== undefined) {
    return {
      ...e,
      args: e.args.map((a, i) => {
        const site = mine.get(i);
        return site === undefined ? rewriteExpr(at, a) : passedIndex(at, a, site);
      }),
    };
  }
  const inner = mapChildren(e, (c) => rewriteExpr(at, c));
  if ((inner.op === 'varref' || inner.op === 'param') && at.by.has(inner.name)) {
    const name = at.by.get(inner.name)!;
    const index: Expr = { op: 'varref', type: u32T, name: cellIndexName(inner.name) };
    const read = cellRead(name.type, index);
    return isReadAtCall(e) ? readAtCall(read) : read;
  }
  return inner;
}

function rewriteStmt(at: Rewrite, s: Stmt): Stmt {
  if ((s.s === 'var' || s.s === 'let') && at.by.has(s.name)) {
    const name = at.by.get(s.name)!;
    const init = s.s === 'var' ? s.init : s.expr;
    const value: Expr =
      init === undefined ? zeroOfInner(name.type, (n) => at.structs.get(n)) : rewriteExpr(at, init);
    return inTheUnitOf(s, {
      s: 'var',
      name: cellIndexName(s.name),
      type: u32T,
      init: name.existing === true ? value : newCell(name.type, value, name.site),
      ...(s.span !== undefined ? { span: s.span } : {}),
    });
  }
  return mapStmtExpr(
    s,
    (e) => rewriteExpr(at, e),
    (b) => rewriteStmt(at, b),
  );
}

function rewriteFunction(f: FuncDecl, at: Rewrite): FuncDecl {
  const mine = at.indexed.get(f.name);
  const entry: Stmt[] = f.params
    .filter((p, i) => at.by.has(p.name) && mine?.has(i) !== true)
    .map((p) => ({
      s: 'var' as const,
      name: cellIndexName(p.name),
      type: u32T,
      init: newCell(p.type, { op: 'param', type: p.type, name: p.name }, at.by.get(p.name)!.site),
    }));
  const params = f.params.map((p, i) =>
    mine?.has(i) === true ? { name: cellIndexName(p.name), type: u32T } : p,
  );
  const rest = f.body.map((s) => rewriteStmt(at, s));
  return { ...f, params, body: [...entry, ...rest] };
}

function linkCalls(funcs: readonly FuncDecl[], indexed: Pick<Indexed, 'has' | 'size'>): void {
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const link = (e: Expr): void =>
    eachExpr(e, (x) => {
      const fn = calledFunction(x) ?? '';
      const decl = indexed.has(fn) ? byName.get(fn) : undefined;
      if (decl !== undefined) (x as { declRef?: FuncDecl }).declRef = decl;
    });
  const walk = (s: Stmt): void => eachStmtExpr(s, link, walk);
  if (indexed.size > 0) for (const f of funcs) f.body.forEach(walk);
}

function writeBack(funcs: FuncDecl[], rewritten: readonly FuncDecl[], helpers: FuncDecl[]): void {
  const added = rewritten.slice(funcs.length);
  funcs.forEach((f, i) => Object.assign(f, rewritten[i]));
  funcs.push(...added);
  funcs.unshift(...helpers);
}

class Declarations extends Map<string, StructDecl> {
  override get(name: string): StructDecl | undefined {
    return super.get(name) ?? optionalDeclOf(name);
  }
}

function isCollected(type: ShaderType, structs: ReadonlyMap<string, StructDecl>): boolean {
  if (type.kind === 'array') return isCollected(type.elem, structs);
  if (type.kind !== 'struct') return true;
  const fields = structs.get(type.name)?.fields;
  return fields !== undefined && fields.every((f) => isCollected(f.type, structs));
}

function cellBytes(type: ShaderType, structs: ReadonlyMap<string, StructDecl>): number {
  const inner = optionalInner(type);
  if (inner !== undefined) return cellBytes(inner, structs) + 16;
  if (!isCollected(type, structs)) return 0;
  const { size, align } = typeLayout(type, 'std430', structs);
  return Math.ceil(size / align) * align;
}

const isError = (d: TsCompilerDiagnostic): boolean => d.category === 'error';

function usedKinds(funcs: readonly FuncDecl[]): readonly CellKind[] {
  const used = new Set<string>();
  const read = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op === 'call') used.add(x.fn);
      if (x.op === 'varref') used.add(x.name);
    });
  const walk = (s: Stmt): void => eachStmtExpr(s, read, walk);
  for (const f of funcs) f.body.forEach(walk);
  return cellKinds().filter(
    (k) => used.has(k.makeName) || used.has(k.arrayName) || k.sites.length > 0,
  );
}

export function applyCells(
  sourceFile: SourceFile,
  funcs: FuncDecl[],
  collected: CollectedStruct[],
  declared: readonly string[],
  diagnostics: TsCompilerDiagnostic[],
): ModuleVarDecl[] {
  const structs = new Declarations(collected.map((s) => [s.decl.name, s.decl]));
  const indexed = settleShared(sourceFile, funcs, structs, diagnostics);
  settleCopiedCaptures(sourceFile, funcs, diagnostics, (name) => structs.get(name));
  const rewritten = funcs.map((f) => {
    const by = celledIn(f.name);
    return nameCellIndexes(
      by.size === 0 && indexed.size === 0 ? f : rewriteFunction(f, { by, indexed, structs }),
    );
  });
  const kinds = usedKinds(rewritten);
  if (kinds.length === 0) {
    writeBack(funcs, rewritten, []);
    linkCalls(funcs, indexed);
    return [];
  }
  const { counts, unbounded: open } = allocationCounts(
    rewritten,
    new Set(kinds.map((k) => k.makeName)),
  );
  let bytes = 0;
  for (const kind of kinds) {
    const at = kind.sites[0];
    if (open.has(kind.makeName) && at !== undefined) diagnostics.push(unbounded(sourceFile, at));
    kind.array.size = Math.max(1, counts.get(kind.makeName) ?? 1);
    bytes += kind.array.size * cellBytes(kind.type, structs);
  }
  const first = kinds.find((k) => k.sites.length > 0)?.sites[0];
  const twice = reachedTwoWays(rewritten);
  if (twice !== undefined && first !== undefined && !diagnostics.some(isError))
    diagnostics.push(twoWays(sourceFile, first, shownCallee(sourceFile, twice.callee)));
  if (bytes > CELL_BYTES && first !== undefined)
    diagnostics.push(tooLarge(sourceFile, first, bytes));
  const names = [...declared, ...structs.keys(), ...renamedOf(sourceFile).values()];
  const passed = takeIndexes(rewritten, exportedNames(sourceFile), names);
  const named = nameCells([...passed.funcs, ...passed.added], kinds, names);
  noteCaptureStores(sourceFile, named.kinds);
  writeBack(
    funcs,
    named.funcs,
    named.kinds.map((k) => k.helper),
  );
  linkCalls(funcs, new Set([...indexed.keys(), ...passed.added.map((f) => f.name)]));
  for (const { box } of named.kinds)
    if (box !== undefined) collected.push({ decl: box, packing: 'wgsl', spelling: 'interface' });
  return named.kinds.flatMap(({ array, arrayName, topName }) => [
    { name: arrayName, space: 'private', type: array as ShaderType },
    { name: topName, space: 'private', type: u32T },
  ]);
}
