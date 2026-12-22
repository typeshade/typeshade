import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/index.js';
import { stageOf } from '../../ir/index.js';
import { mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { namesInModule } from '../../passes/fresh-names.js';
import { bodyHasRaw } from '../../passes/opt/expr-utils.js';
import { autoVars } from '../../passes/opt/index.js';
import { freshSpelling } from '../../passes/variable-names.js';
import { plannedNames, type SpellingPlan } from '../../spelling-plan.js';

type Scope = Map<string, string>;

function read(e: Expr, scope: Scope): Expr {
  const name = e.op === 'param' || e.op === 'varref' ? scope.get(e.name) : undefined;
  return mapChildren(name === undefined ? e : ({ ...e, name } as Expr), (c) => read(c, scope));
}

function renameIn(f: FuncDecl, fresh: (name: string) => string | undefined): FuncDecl {
  const declare = (name: string, scope: Scope): string => {
    const free = fresh(name) ?? name;
    scope.set(name, free);
    return free;
  };
  const block = (body: readonly Stmt[], outer: Scope): Stmt[] => {
    const scope = new Map(outer);
    return body.map((s) => statement(s, scope));
  };
  const statement = (s: Stmt, scope: Scope): Stmt => {
    const value = (e: Expr): Expr => read(e, scope);
    if (s.s === 'let' || s.s === 'var') {
      const out = mapStmtExpr(s, value) as typeof s;
      return { ...out, name: declare(s.name, scope) };
    }
    if (s.s === 'if')
      return {
        ...s,
        arms: s.arms.map((a) => ({
          cond: value(a.cond),
          body: block(a.body, scope),
        })),
        ...(s.elseBody && { elseBody: block(s.elseBody, scope) }),
      };
    if (s.s === 'switch')
      return {
        ...s,
        scrut: value(s.scrut),
        cases: s.cases.map((c) => ({ ...c, body: block(c.body, scope) })),
        ...(s.defaultBody && { defaultBody: block(s.defaultBody, scope) }),
      };
    if (s.s === 'for') {
      const loop = new Map(scope);
      const init = statement(s.init, loop);
      const counter = s.counted && loop.get(s.counted.name);
      return {
        ...s,
        init,
        cond: read(s.cond, loop),
        update: statement(s.update, loop),
        body: block(s.body, loop),
        ...(s.counted && {
          counted: { ...s.counted, name: counter ?? s.counted.name },
        }),
      };
    }
    return mapStmtExpr(s, value);
  };
  const scope: Scope = new Map();
  const params = f.params.map((p) =>
    stageOf(f) === undefined ? { ...p, name: declare(p.name, scope) } : p,
  );
  if (stageOf(f) !== undefined) for (const p of f.params) scope.set(p.name, p.name);
  return { ...f, params, body: block(f.body, scope) };
}

function moduleObjectNames(m: ModuleDecl): Set<string> {
  const loose = new Set(
    m.bindings.flatMap((b) =>
      b.glsl === 'loose' && b.type.kind === 'struct' ? [b.type.name] : [],
    ),
  );
  return new Set(
    [
      ...m.bindings,
      ...(m.vars ?? []),
      ...m.consts,
      ...(m.overrides ?? []),
      ...m.structs.filter((s) => loose.has(s.name)).flatMap((s) => s.fields),
    ].map((o) => o.name),
  );
}

export function freeModuleObjectNames(authored: ModuleDecl, plan: SpellingPlan): ModuleDecl {
  const m = autoVars(authored);
  const objects = moduleObjectNames(m);
  const taken = new Set([...namesInModule(m), ...plannedNames(plan.glsl)]);
  let renamed = false;
  const funcs = m.funcs.map((f) => {
    if (bodyHasRaw(f.body)) return f;
    const used = new Set(taken);
    return renameIn(f, (name) => {
      if (!objects.has(name)) return undefined;
      const free = freshSpelling(
        name,
        (c) => used.has(c),
        () => false,
      );
      used.add(free);
      renamed = true;
      return free;
    });
  });
  return renamed ? { ...m, funcs } : authored;
}
