// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).

import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import type { TsCode } from '../codes.js';
import { typeKey } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { writtenTypes, type WrittenTypes } from '../written-types.js';
import { loweredDefaults } from './param-defaults.js';

interface Pending {
  readonly sourceFile: SourceFile;
  readonly node: Node;
  readonly message: string;
  readonly code: TsCode;
  readonly type: ShaderType | undefined;
  readonly name?: string;
  readonly within?: FuncDecl | undefined;
}

const PENDING = new WeakMap<TsCompilerDiagnostic[], Map<string, Pending>>();
const WRITTEN = new WeakMap<TsCompilerDiagnostic[], ShaderType[]>();

export function heldRefusal(
  diagnostics: TsCompilerDiagnostic[],
  name: string,
  type: ShaderType,
): boolean {
  const key = typeKey(type);
  const hit = [...(PENDING.get(diagnostics)?.values() ?? [])].some(
    (p) => p.name === name && p.type !== undefined && typeKey(p.type) === key,
  );
  if (hit) {
    const list = WRITTEN.get(diagnostics) ?? [];
    list.push(type);
    WRITTEN.set(diagnostics, list);
  }
  return hit;
}

export function deferRefusal(diagnostics: TsCompilerDiagnostic[], p: Pending): void {
  let held = PENDING.get(diagnostics);
  if (held === undefined) PENDING.set(diagnostics, (held = new Map()));
  const type = p.type === undefined ? '' : typeKey(p.type);
  const owner = p.within?.name ?? '';
  held.set(`${p.node.getStart(p.sourceFile)}:${type}:${owner}:${p.message}`, p);
}

export function movePendingShares(
  from: readonly TsCompilerDiagnostic[],
  to: TsCompilerDiagnostic[],
): void {
  const held = PENDING.get(from as TsCompilerDiagnostic[]);
  if (held === undefined) return;
  for (const p of held.values()) deferRefusal(to, p);
  held.clear();
  const written = WRITTEN.get(from as TsCompilerDiagnostic[]);
  if (written !== undefined) WRITTEN.set(to, [...(WRITTEN.get(to) ?? []), ...written]);
}

function runBy(fn: FuncDecl, funcs: readonly FuncDecl[]): readonly FuncDecl[] {
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const run = new Set<FuncDecl>();
  let isKnown = true;
  const follow = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op !== 'call') return;
      const callee = byName.get(x.fn);
      if (callee !== undefined) add(callee);
      else if (x.declRef !== undefined) isKnown = false;
    });
  const visit = (s: Stmt): void => eachStmtExpr(s, follow, visit);
  const add = (f: FuncDecl): void => {
    if (run.has(f)) return;
    run.add(f);
    f.body.forEach(visit);
    loweredDefaults(f).forEach(follow);
  };
  add(byName.get(fn.name) ?? fn);
  return isKnown ? [...run] : funcs;
}

export function resolvePendingShares(
  funcs: readonly FuncDecl[],
  constructors: ReadonlySet<FuncDecl>,
  structs: readonly StructDecl[],
  diagnostics: TsCompilerDiagnostic[],
): void {
  const held = PENDING.get(diagnostics);
  if (held === undefined || held.size === 0) return;
  const also = WRITTEN.get(diagnostics) ?? [];
  const typesIn = (some: readonly FuncDecl[]): WrittenTypes =>
    writtenTypes(some, constructors, structs, also);
  const types = typesIn(funcs);
  const said = new Set<string>();
  for (const p of held.values()) {
    if (p.type !== undefined && !types.writes(p.type)) continue;
    if (p.type !== undefined && p.within !== undefined)
      if (!typesIn(runBy(p.within, funcs)).writes(p.type)) continue;
    const refusal = `${p.node.getStart(p.sourceFile)}:${p.message}`;
    if (said.has(refusal)) continue;
    said.add(refusal);
    diagnostics.push(makeDiagnostic(p.sourceFile, p.node, p.message, p.code));
  }
  held.clear();
}
