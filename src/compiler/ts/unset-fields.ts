import type { SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { classFunctionOf } from './lower/class-methods/model.js';
import { noteAssignedFields } from './unset-fields/assigned-fields.js';
import { constructionRules } from './unset-fields/construction-rules.js';
import { firstUnset, isUnset } from './unset-fields/shape.js';
import { stepsOf } from './unset-fields/steps.js';
import { UnsetWalk } from './unset-fields/walk.js';

function callersOf(funcs: readonly FuncDecl[]): ReadonlyMap<string, ReadonlySet<string>> {
  const callers = new Map<string, Set<string>>();
  for (const f of funcs) {
    const see = (e: Expr): void =>
      eachExpr(e, (x) => {
        if (x.op !== 'call' || x.fn === f.name) return;
        callers.set(x.fn, (callers.get(x.fn) ?? new Set()).add(f.name));
      });
    const visit = (s: Stmt): void => eachStmtExpr(s, see, visit);
    f.body.forEach(visit);
  }
  return callers;
}

function reaching(
  from: ReadonlySet<string>,
  callers: ReadonlyMap<string, ReadonlySet<string>>,
): ReadonlySet<string> {
  const reached = new Set(from);
  for (const name of reached) for (const caller of callers.get(name) ?? []) reached.add(caller);
  return reached;
}

export function refuseUnsetReads(
  m: ModuleDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const built = m.funcs.filter((f) => {
    const site = classFunctionOf(f)?.constructs;
    return (
      site !== undefined && site.level === 0 && stepsOf(site.chain).list.length > 1 && site.isBuilt
    );
  });
  if (built.length === 0 || diagnostics.some((d) => d.category === 'error')) return;
  const rules = constructionRules(m.structs ?? [], sourceFile, diagnostics);
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const walk = new UnsetWalk(byName, rules);
  const leaving = new Set<string>();
  for (const f of built) noteAssignedFields(classFunctionOf(f)!.constructs!.chain[0]!, f, byName);
  for (const f of built) {
    const { value, state } = walk.settle(f);
    if (state.leavesUnset) leaving.add(f.name);
    if (value === 'set' || isUnset(value)) continue;
    for (const part of value.parts.values()) {
      const held = isUnset(part) ? undefined : firstUnset(part);
      if (held !== undefined) rules.refuse(held.says(), f.span);
    }
  }
  if (leaving.size === 0) return;
  const callers = callersOf(m.funcs);
  const keepers = reaching(leaving, callers);
  const after = new UnsetWalk(byName, rules, keepers);
  for (const f of m.funcs) {
    if (keepers.has(f.name) && !callers.has(f.name)) after.settle(f);
  }
}
