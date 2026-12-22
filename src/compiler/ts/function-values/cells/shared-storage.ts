import type ts from 'typescript';
import type { Expr, FuncDecl, ModuleDecl, ModuleVarDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { fnReads, fnWrites } from '../../../../core/passes/effects.js';
import { TS_CODES } from '../../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { PASS_IT } from '../../object-classes/pass-it.js';
import { placeOf } from '../../object-classes/written-while-held.js';
import { cellKinds } from './registry.js';

export function refuseSharedCellStorage(
  sourceFile: ts.SourceFile,
  funcs: readonly FuncDecl[],
  vars: readonly ModuleVarDecl[],
  shownOf: (fn: string) => string,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const module = { funcs, vars, bindings: [], structs: [], consts: [] } as unknown as ModuleDecl;
  const reads = fnReads(module);
  const writes = fnWrites(module);
  const cells = new Set(vars.map((v) => v.name));
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const said = new Set<number | undefined>();
  const visit = (call: Expr): void => {
    if (call.op !== 'call') return;
    const callee = byName.get(call.fn);
    const taken = (callee?.params ?? []).flatMap((p, i) => {
      const root = call.args[i] && placeOf(call.args[i]).root;
      return p.mode === 'inout' && root !== undefined && cells.has(root)
        ? [{ root, isWritten: writes.get(call.fn)?.has(p.name) === true }]
        : [];
    });
    const clashes = taken.some(({ root, isWritten }, i) => {
      if (writes.get(call.fn)?.has(root)) return true;
      if (isWritten && reads.get(call.fn)?.has(root)) return true;
      return taken.some((t, j) => j !== i && t.root === root && (t.isWritten || isWritten));
    });
    if (!clashes || said.has(call.span?.start)) return;
    said.add(call.span?.start);
    diagnostics.push(
      diagnosticAtSpan(
        sourceFile,
        call.span,
        siteOf(taken[0]!.root),
        sharedStorage(shownOf(call.fn)),
        TS_CODES.UNSUPPORTED,
      ),
    );
  };
  const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
  for (const f of funcs) f.body.forEach(walk);
}

const siteOf = (cells: string): ts.Node | undefined =>
  cellKinds().find((k) => k.arrayName === cells)?.sites[0];

const sharedStorage = (callee: string): string =>
  `"${callee}" writes an object that this call hands to it, and a function value or an object ` +
  `literal holds that object, or another one of its type, while "${callee}" runs. The two are ` +
  `in one storage, which a call cannot reach in two ways: that is not supported yet (change ` +
  `0162, deviation D5: the cell of a by-reference capture). ${PASS_IT}`;
