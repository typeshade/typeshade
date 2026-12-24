// Backend identifier spelling only: the authored IR, reflection and CPU names stay intact.
// Implements: Rule 3.2, Rule 3.3, Rule 3.4 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import { mapChildren, mapStmtExpr } from '../ir/visit.js';
import { stageOf } from '../ir/index.js';
import { GLSL_RESERVED_PREFIXES } from '../reserved-words.js';
import { hostNameOf } from '../host-spelling.js';

/** The fresh emitted spelling of `name`: `$` becomes `_`, each other character outside
 *  `[A-Za-z0-9_]` becomes `u<hex>`, runs of `_` collapse, a `gl_` prefix becomes `ts_gl_`, and a
 *  bare `_` becomes `value`. The first candidate is `<stem>_`, then `<stem>_1`, `<stem>_2`, … The
 *  first that is neither `bad` nor `taken` wins. Pure: the caller records it in its own set. */
export function freshSpelling(
  name: string,
  taken: (candidate: string) => boolean,
  bad: (candidate: string) => boolean,
): string {
  let base = name
    .replace(/\$/g, '_')
    .replace(/[^A-Za-z0-9_]/gu, (character) => `u${character.codePointAt(0)!.toString(16)}`)
    .replace(/_+/g, '_');
  if (base.startsWith('gl_')) base = `ts_${base}`;
  if (base === '_') base = 'value';
  let stem = base.endsWith('_') ? base.slice(0, -1) : base;
  if (bad(`${stem}_`) && GLSL_RESERVED_PREFIXES.some((prefix) => `${stem}_`.startsWith(prefix)))
    stem = `${stem.startsWith('_') ? 'ts' : 'ts_'}${stem}`;
  for (let i = 0; ; i++) {
    const candidate = i === 0 ? `${stem}_` : `${stem}_${i}`;
    if (!bad(candidate) && !taken(candidate)) return candidate;
  }
}

/** Renames the locals and helper parameters `reserved` names, per function, and every reference.
 *
 *  `planned` (Proposal 0070): the emitted names of the spelling plan of the target. The plan owns
 *  the module-scope names (consts, module variables, bindings, structs, fields) and the
 *  entry-point parameters, so this pass never renames them. It avoids every planned name for its
 *  own spellings. Both writers pass it: WGSL in `preOptimize`, GLSL after the late pass
 *  `spellModule`, so the names it sees are already the emitted ones of the plan.
 *
 *  `predeclared` (Proposal 0070 D-C10-1): a local or helper parameter named like one of these, or
 *  like a struct, is renamed too, in every function, since it hides the builtin or the
 *  constructor there (Tint refuses `fn f(max: f32) -> f32 { return max(1.0, 3.0); }`), and a
 *  lifted initializer adds such a call to a function whose source holds none.
 *
 *  A local or helper parameter named like a module constant its function reads is renamed too,
 *  since it hides the constant there (Rule 3.2). The source never spells that read with the
 *  constant's own name, which the parameter hides in TypeScript as well; it spells it `Voice.OFFSET`
 *  and the module emits the constant as `Voice_OFFSET`, as it does an enum member (`E_A`) and a
 *  namespace constant (`Ns_K`). Neither a parameter of an entry, which is the plan's, nor a module
 *  variable, whose `varref` the late rename cannot tell from a parameter's own, is looked at here.
 *
 *  So is one named like a module function its function calls (#1010). A call prints the name of its
 *  function, and the source never spells it with the emitted name either: it calls `Voice.shift(3)`,
 *  the module emits `Voice_shift`, and a parameter of that name would be the thing called. The
 *  same holds for a namespace's function (`Ns_f`), an instance of a generic function (`pick_u32`),
 *  a local function (`g_bump`) and the copy of a function that takes a function (`apply_inc`). */
export function sanitizeVariableNames(
  module: ModuleDecl,
  reserved: (name: string) => boolean,
  planned: ReadonlySet<string>,
  predeclared?: ReadonlySet<string>,
): ModuleDecl {
  const collect = (body: readonly Stmt[], names: Set<string>): void => {
    for (const stmt of body) {
      if (stmt.s === 'let' || stmt.s === 'var') names.add(stmt.name);
      // Use the shared statement traversal to cover loops, branches and switches.
      mapStmtExpr(
        stmt,
        (expr) => expr,
        (child) => {
          collect([child], names);
          return child;
        },
      );
    }
  };
  const taken = new Set([
    ...module.consts.map((c) => c.name),
    ...module.bindings.map((b) => b.name),
    ...(module.overrides ?? []).map((o) => o.name),
    ...(module.vars ?? []).map((v) => v.name),
    ...module.structs.flatMap((s) => [s.name, ...s.fields.map((f) => f.name)]),
    ...module.funcs.map((f) => f.name),
    ...(module.externs ?? []).map((e) => hostNameOf(e.name)),
    ...planned,
  ]);
  for (const func of module.funcs) {
    func.params.forEach((p) => taken.add(p.name));
    collect(func.body, taken);
  }
  // The names this pass renames: the locals, and the parameters of a helper. An entry's
  // parameters are the plan's (`members`), so they are not in this set.
  const variableNames = new Set<string>();
  for (const func of module.funcs) {
    if (stageOf(func) === undefined) func.params.forEach((p) => variableNames.add(p.name));
    collect(func.body, variableNames);
  }
  const callable = new Set([...(predeclared ?? []), ...module.structs.map((st) => st.name)]);
  const hides = (name: string): boolean => reserved(name) || callable.has(name);
  // The names one function declares that this pass may rename: its locals, and its parameters when
  // it is a helper.
  const namesOf = (func: FuncDecl): Set<string> => {
    const names = new Set(stageOf(func) === undefined ? func.params.map((p) => p.name) : []);
    collect(func.body, names);
    return names;
  };
  // Whether `name`, declared in `func`, hides a module constant that `func` reads (Rule 3.2), or a
  // module function that `func` calls (#1010). The body is walked for what it reads, or calls, only
  // when `name` is the name of a constant, or of a function.
  const mentions = (
    cache: Map<FuncDecl, ReadonlySet<string>>,
    func: FuncDecl,
    pick: (e: Expr) => string | undefined,
  ): ReadonlySet<string> => {
    let found = cache.get(func);
    if (found === undefined) {
      const names = new Set<string>();
      const visit = (e: Expr): Expr => {
        const picked = pick(e);
        if (picked !== undefined) names.add(picked);
        return mapChildren(e, visit);
      };
      const walk = (stmt: Stmt): Stmt => mapStmtExpr(stmt, visit, walk);
      func.body.forEach(walk);
      cache.set(func, (found = names));
    }
    return found;
  };
  const constantNames = new Set(module.consts.map((c) => c.name));
  const functionNames = new Set(module.funcs.map((f) => f.name));
  const overrideNames = new Set((module.overrides ?? []).map((o) => o.name));
  const overridesRead = new Map<FuncDecl, ReadonlySet<string>>();
  const constantsRead = new Map<FuncDecl, ReadonlySet<string>>();
  const functionsCalled = new Map<FuncDecl, ReadonlySet<string>>();
  const hidesModuleName = (func: FuncDecl, name: string): boolean =>
    (constantNames.has(name) &&
      mentions(constantsRead, func, (e) => (e.op === 'constref' ? e.name : undefined)).has(name)) ||
    (overrideNames.has(name) &&
      mentions(overridesRead, func, (e) => (e.op === 'overrideref' ? e.name : undefined)).has(
        name,
      )) ||
    (functionNames.has(name) &&
      mentions(functionsCalled, func, (e) => (e.op === 'call' ? e.fn : undefined)).has(name));
  if (
    ![...variableNames].some(hides) &&
    !module.funcs.some((func) => [...namesOf(func)].some((name) => hidesModuleName(func, name)))
  )
    return module;
  const fresh = (name: string, used = taken): string => {
    const candidate = freshSpelling(name, (c) => used.has(c), reserved);
    used.add(candidate);
    return candidate;
  };
  const expression = (locals: ReadonlyMap<string, string>, expr: Expr): Expr => {
    let name: string | undefined;
    if (expr.op === 'param') name = locals.get(expr.name);
    if (expr.op === 'varref') name = locals.get(expr.name);
    return mapChildren(name === undefined ? expr : ({ ...expr, name } as Expr), (child) =>
      expression(locals, child),
    );
  };
  const funcs = module.funcs.map((func) => {
    const names = namesOf(func);
    const locals = new Map<string, string>();
    const used = new Set(taken);
    for (const name of names)
      if (hides(name) || hidesModuleName(func, name)) locals.set(name, fresh(name, used));
    const rewrite = (stmt: Stmt): Stmt => {
      const renamed =
        (stmt.s === 'let' || stmt.s === 'var') && locals.has(stmt.name)
          ? { ...stmt, name: locals.get(stmt.name)! }
          : stmt;
      return mapStmtExpr(renamed, (expr) => expression(locals, expr), rewrite);
    };
    return {
      ...func,
      params: func.params.map((p) => ({ ...p, name: locals.get(p.name) ?? p.name })),
      body: func.body.map(rewrite),
    };
  });
  return { ...module, funcs };
}
