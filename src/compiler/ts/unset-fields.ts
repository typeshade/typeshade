import type { SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { classFunctionOf } from './lower/class-methods/model.js';
import { constructionRules } from './unset-fields/construction-rules.js';
import { keptTypes } from './unset-fields/kept-types.js';
import { isUnset, reasonsOf, reasonsWithin, type Unset } from './unset-fields/shape.js';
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

const byStaleness = (reasons: readonly Unset[]): readonly [readonly Unset[], readonly Unset[]] => [
  reasons.filter(({ isStale }) => isStale === true),
  reasons.filter(({ isStale }) => isStale !== true),
];

export function refuseUnsetReads(
  m: ModuleDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const built = m.funcs.filter((f) => {
    const site = classFunctionOf(f)?.constructs;
    return site !== undefined && site.level === 0 && site.isBuilt;
  });
  if (built.length === 0 || diagnostics.some((d) => d.category === 'error')) return;
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const rules = constructionRules(m.structs ?? [], keptTypes(m), sourceFile, diagnostics);
  const walk = new UnsetWalk(byName, rules);
  const leaving = new Set<string>();
  for (const f of built) {
    const { value, state } = walk.settle(f);
    if (state.leavesUnset) leaving.add(f.name);
    if (value === 'set' || isUnset(value)) continue;
    for (const part of value.parts.values()) {
      if (!isUnset(part)) {
        const [stale, others] = byStaleness(reasonsWithin(part));
        if (stale.length > 0) leaving.add(f.name);
        if (others.length > 0) rules.refuse(others, f.span);
      } else {
        const lost = reasonsOf(part).filter(({ saysAfter }) => saysAfter !== undefined);
        if (lost.length > 0)
          rules.refuse(
            lost.map((reason) => ({ ...reason, says: reason.saysAfter! })),
            f.span,
          );
      }
    }
  }
  const callers = leaving.size === 0 ? new Map() : callersOf(m.funcs);
  const keepers = reaching(leaving, callers);
  const after = new UnsetWalk(byName, rules, keepers);
  for (const f of m.funcs) {
    if (keepers.has(f.name) && !callers.has(f.name)) after.settle(f);
  }
  rules.sayFound();
}
