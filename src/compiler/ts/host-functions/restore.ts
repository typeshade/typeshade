import type { SourceFile } from 'typescript/ast';
import { shownName } from '../../../core/ir/marked-names.js';
import type { Expr, StructDecl, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import { giveWayToHosts, type Declarations } from './give-way.js';
import {
  externsOf,
  hostDeclsOf,
  recordHostDecls,
  renamedOf,
  unmarkHostNames,
  type ExternPart,
} from './registry.js';

interface Lowered extends Omit<Declarations, 'structs'> {
  readonly structs: readonly { readonly decl: StructDecl }[];
}

export function restoreHostNames(
  sourceFile: SourceFile,
  lowered: Lowered,
  diagnostics: { message: string }[],
): ExternPart {
  unmarkHostNames(diagnostics);
  for (const d of diagnostics) d.message = shownName(d.message);
  const authored = renamedOf(sourceFile);
  const { funcs } = lowered;
  if (authored.size === 0) return externsOf(sourceFile);
  const structs = lowered.structs.map((s) => s.decl);
  giveWayToHosts({ ...lowered, structs }, new Set(authored.values()));
  const rename = (e: Expr): Expr => {
    const inner = mapChildren(e, rename);
    if (inner.op === 'externref') return { ...inner, name: authored.get(inner.name) ?? inner.name };
    if (inner.op !== 'call' || inner.host !== true) return inner;
    const fn = authored.get(inner.fn) ?? inner.fn;
    if (inner.declRef !== undefined) (inner.declRef as { name: string }).name = fn;
    return { ...inner, fn };
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, rename, stmt);
  for (const f of funcs) (f as { body: readonly Stmt[] }).body = f.body.map(stmt);
  recordHostDecls(
    sourceFile,
    hostDeclsOf(sourceFile).map((d) => ({ ...d, name: authored.get(d.name) ?? d.name })),
  );
  return externsOf(sourceFile);
}
