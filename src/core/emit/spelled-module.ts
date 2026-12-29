// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Backend } from '../backend.js';
import { isBuiltinCall } from '../builtin-ids.js';
import { collectFnRefs } from '../ir/collect-refs.js';
import { ioAttrOf } from '../ir/entry-io.js';
import { stageOf } from '../ir/index.js';
import { isMade } from '../ir/made.js';
import type { Expr, ModuleDecl, Stmt } from '../ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../ir/visit.js';
import { collectLocals } from '../passes/opt/expr-utils.js';
import { entryFieldNames, looseFieldNames, namesInModule } from '../passes/fresh-names.js';
import { renameTargetOf } from '../passes/rename-predeclared.js';
import { spellModule } from '../passes/spell-names.js';
import { freshSpelling } from '../passes/variable-names.js';
import { unspellable } from '../reserved-words.js';
import {
  inheritSpellings,
  spellingsOf,
  type SpellTarget,
  type TargetSpellings,
} from '../spelling-plan.js';

function declaredNames(m: ModuleDecl, target: SpellTarget, withFields: boolean): Set<string> {
  const declared = [
    ...m.consts,
    ...m.bindings,
    ...m.structs,
    ...(m.vars ?? []),
    ...(m.overrides ?? []),
    ...(m.externs ?? []),
    ...m.funcs.filter((f) => !isMade(f)),
  ];
  const names = new Set(declared.map((d) => d.name));
  for (const x of m.externs ?? []) {
    const spelling = x.spelling?.[target];
    if (spelling !== undefined) names.add(spelling);
  }
  if (target === 'glsl' && withFields) {
    for (const f of m.funcs) for (const name of entryFieldNames(m, f)) names.add(name);
    for (const name of entryInputNames(m)) names.add(name);
    for (const name of looseFieldNames(m)) names.add(name);
  }
  return names;
}

function entryInputNames(m: ModuleDecl): string[] {
  return m.funcs
    .filter((f) => stageOf(f) !== undefined)
    .flatMap((f) => f.params)
    .filter((p) => p.type.kind !== 'struct' && ioAttrOf(p).builtin === undefined)
    .map((p) => p.name);
}

function spelledNames(plan: TargetSpellings, written: ReadonlySet<string>): string[] {
  const maps = [
    plan.funcs,
    plan.entries,
    plan.consts,
    plan.vars,
    plan.bindings,
    plan.overrides,
    plan.structs,
  ];
  return [...written].flatMap((name) => {
    const block = plan.uniformBlocks.get(name);
    const spelled = maps.flatMap((map) => map.get(name) ?? []);
    return block ? [...spelled, block.block, block.member] : spelled;
  });
}

function hiddenFromCallers(m: ModuleDecl, names: ReadonlySet<string>): Set<string> {
  const hidden = new Set<string>();
  for (const f of m.funcs) {
    const bound = new Set(f.params.map((p) => p.name));
    collectLocals(f.body, bound);
    if (![...bound].some((name) => names.has(name))) continue;
    for (const name of collectFnRefs(f).calls) if (bound.has(name)) hidden.add(name);
  }
  return hidden;
}

export function renameMadeFunctions(
  m: ModuleDecl,
  plan: TargetSpellings | undefined,
  target: SpellTarget,
  against: 'declarations' | 'declarations and callers',
): ModuleDecl {
  const names = new Set(
    m.funcs.filter((f) => isMade(f) && stageOf(f) === undefined).map((f) => f.name),
  );
  if (names.size === 0) return m;
  const declared = declaredNames(m, target, against === 'declarations and callers');
  const others = new Set([...declared, ...(plan ? spelledNames(plan, declared) : [])]);
  const hidden = against === 'declarations' ? new Set<string>() : hiddenFromCallers(m, names);
  const clashing = [...names].filter((name) => others.has(name) || hidden.has(name));
  if (clashing.length === 0) return m;
  const taken = new Set([...others, ...namesInModule(m)]);
  const renames = new Map<string, string>();
  for (const name of clashing) {
    const fresh = freshSpelling(
      name,
      (c) => taken.has(c),
      (c) => unspellable(target, c),
    );
    taken.add(fresh);
    renames.set(name, fresh);
  }
  const done = new Map<Expr, Expr>();
  const expression = (expr: Expr): Expr => {
    let next = done.get(expr);
    if (next === undefined) {
      next = mapChildren(expr, expression);
      const fn = next.op === 'call' && !isBuiltinCall(next) ? renames.get(next.fn) : undefined;
      if (fn !== undefined) next = { ...next, fn } as Expr;
      done.set(expr, next);
    }
    return next;
  };
  const statement = (stmt: Stmt): Stmt => mapStmtExpr(stmt, expression, statement);
  return inheritSpellings(
    {
      ...m,
      funcs: m.funcs.map((f) => ({
        ...f,
        name: renames.get(f.name) ?? f.name,
        body: f.body.map(statement),
      })),
      consts: m.consts.map((c) => (c.valueExpr ? { ...c, valueExpr: expression(c.valueExpr) } : c)),
      ...(m.vars && {
        vars: m.vars.map((v) => (v.init ? { ...v, init: expression(v.init) } : v)),
      }),
    },
    m,
  );
}

export function spelledFor(lowered: ModuleDecl, be: Backend): ModuleDecl {
  const target = renameTargetOf(be.id);
  if (target === undefined) return lowered;
  const plan = spellingsOf(lowered)[target];
  const cleared = renameMadeFunctions(lowered, plan, target, 'declarations');
  const spelled = inheritSpellings(spellModule(cleared, plan, target), lowered);
  return renameMadeFunctions(spelled, plan, target, 'declarations and callers');
}
