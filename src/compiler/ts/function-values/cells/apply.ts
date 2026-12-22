// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type ts from 'typescript';
import type { Expr, FuncDecl, ModuleVarDecl, Stmt } from '../../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../../core/ir/types.js';
import { eachExpr, mapChildren, mapStmtExpr } from '../../../../core/ir/visit.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { makeDiagnostic } from '../../diagnostic.js';
import {
  cellIndexName,
  cellKinds,
  cellRead,
  celledIn,
  newCell,
  type CelledName,
} from './registry.js';
import { settleCopiedCaptures } from '../../object-classes/copied-captures.js';
import { settleHeldCopies } from '../../object-classes/written-while-held.js';
import { classFunctionOf } from '../../lower/class-methods/model.js';
import { zeroOfInner, type StructLookup } from '../../optional/values.js';
import type { CollectedStruct } from '../../struct-model.js';
import { refuseSharedCellStorage } from './shared-storage.js';
import { allocationCounts } from './capacity.js';

function rewriteExpr(by: ReadonlyMap<string, CelledName>, e: Expr): Expr {
  const inner = mapChildren(e, (c) => rewriteExpr(by, c));
  if ((inner.op === 'varref' || inner.op === 'param') && by.has(inner.name)) {
    const name = by.get(inner.name)!;
    return cellRead(name.type, {
      op: 'varref',
      type: u32T,
      name: cellIndexName(inner.name),
    });
  }
  return inner;
}

function rewriteStmt(by: ReadonlyMap<string, CelledName>, s: Stmt, structs: StructLookup): Stmt {
  if ((s.s === 'var' || s.s === 'let') && by.has(s.name)) {
    const name = by.get(s.name)!;
    const init = s.s === 'var' ? s.init : s.expr;
    const value = init === undefined ? zeroOfInner(name.type, structs) : rewriteExpr(by, init);
    return {
      s: 'var',
      name: cellIndexName(s.name),
      type: u32T,
      init: name.existing === true ? value : newCell(name.type, value, name.site),
      ...(s.span !== undefined ? { span: s.span } : {}),
    };
  }
  return mapStmtExpr(
    s,
    (e) => rewriteExpr(by, e),
    (b) => rewriteStmt(by, b, structs),
  );
}

function rewriteFunction(
  f: FuncDecl,
  by: ReadonlyMap<string, CelledName>,
  structs: StructLookup,
): FuncDecl {
  const entry: Stmt[] = f.params
    .filter((p) => by.has(p.name))
    .map((p) => ({
      s: 'var' as const,
      name: cellIndexName(p.name),
      type: u32T,
      init: newCell(p.type, { op: 'param', type: p.type, name: p.name }, by.get(p.name)!.site),
    }));
  const rest = f.body.map((s) => rewriteStmt(by, s, structs));
  return { ...f, body: [...entry, ...rest] };
}

export function applyCells(
  sourceFile: ts.SourceFile,
  funcs: FuncDecl[],
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
): ModuleVarDecl[] {
  const decls = new Map(structs.map((s) => [s.decl.name, s.decl]));
  const structOf: StructLookup = (name) => decls.get(name);
  settleHeldCopies(sourceFile, funcs);
  settleCopiedCaptures(sourceFile, funcs, diagnostics, structOf);
  const rewritten = funcs.map((f) => {
    const by = celledIn(f.name);
    return by.size === 0 ? f : rewriteFunction(f, by, structOf);
  });
  const used = new Set<string>();
  for (const f of rewritten)
    for (const s of f.body)
      mapStmtExpr(
        s,
        (e) => {
          eachExpr(e, (x) => {
            if (x.op === 'call' && x.fn.startsWith('cell_new_')) used.add(x.fn);
          });
          return e;
        },
        (b) => b,
      );
  const kinds = cellKinds().filter((k) => used.has(k.makeName) || k.sites.length > 0);
  if (kinds.length === 0) {
    funcs.splice(0, funcs.length, ...rewritten);
    return [];
  }
  const { counts, unbounded: open } = allocationCounts(
    rewritten,
    new Set(kinds.map((k) => k.makeName)),
  );
  const vars: ModuleVarDecl[] = [];
  const helpers: FuncDecl[] = [];
  for (const kind of kinds) {
    const count = counts.get(kind.makeName) ?? 1;
    const at = kind.sites[0];
    if (open.has(kind.makeName) && at !== undefined) diagnostics.push(unbounded(sourceFile, at));
    kind.array.size = Math.max(1, count);
    vars.push(
      { name: kind.arrayName, space: 'private', type: kind.array as ShaderType },
      { name: kind.topName, space: 'private', type: u32T },
    );
    helpers.push(kind.helper);
  }
  const shown = new Map(funcs.map((f) => [f.name, classFunctionOf(f)?.shown]));
  const all = [...helpers, ...rewritten];
  refuseSharedCellStorage(sourceFile, all, vars, (fn) => shown.get(fn) ?? fn, diagnostics);
  funcs.splice(0, funcs.length, ...all);
  return vars;
}

function unbounded(sourceFile: ts.SourceFile, at: ts.Node): TsCompilerDiagnostic {
  return makeDiagnostic(
    sourceFile,
    at,
    'This function value holds a variable in a cell, and a loop (or a function that a loop ' +
      'calls) creates cells without a count the compiler knows: that is not supported yet ' +
      '(change 0162, deviation D5: the cell of a by-reference capture). Create the function ' +
      'value outside the loop, or pass the variable as an argument.',
    TS_CODES.UNSUPPORTED,
  );
}
