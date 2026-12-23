import type { SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import { carryHostDecls, hostDeclsOf, recordHostDecls, type ExternPart } from './registry.js';

export function restoreHostNames(
  sourceFile: SourceFile,
  funcs: readonly FuncDecl[],
  authored: ReadonlyMap<string, string>,
): ExternPart {
  if (authored.size === 0) return carryHostDecls(sourceFile, funcs);
  const rename = (e: Expr): Expr => {
    const inner = mapChildren(e, rename);
    if (inner.op !== 'call' || inner.host !== true) return inner;
    return { ...inner, fn: authored.get(inner.fn) ?? inner.fn };
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, rename, stmt);
  for (const f of funcs) (f as { body: readonly Stmt[] }).body = f.body.map(stmt);
  recordHostDecls(
    sourceFile,
    hostDeclsOf(sourceFile).map((d) => ({ ...d, name: authored.get(d.name) ?? d.name })),
  );
  return carryHostDecls(sourceFile, funcs);
}
