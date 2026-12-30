import { authoredOf } from '../../core/host-spelling.js';
import type { HostDefinitions } from '../../core/host-definitions.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import type { BindingDecl, Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/index.js';
import { typeStructNames } from '../../core/ir/collect-refs.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';
import { renamedApart } from './rename-ir.js';

export interface HostSlice {
  readonly module: ModuleDecl;
  readonly renamed: ReadonlyMap<string, string>;
  readonly functions: readonly string[];
  readonly values: readonly string[];
}

const functionMark = (n: number): string => `typeshade_given_fn${String(n)}`;
const valueMark = (n: number): string => `typeshade_given_value${String(n)}`;

const constantsIn = (e: Expr, out: Set<string>): void =>
  eachExpr(e, (x) => {
    if (x.op === 'constref') out.add(x.name);
  });

function constantsOf(funcs: readonly FuncDecl[]): Set<string> {
  const out = new Set<string>();
  const visit = (s: Stmt): void => eachStmtExpr(s, (e) => constantsIn(e, out), visit);
  for (const f of funcs) f.body.forEach(visit);
  return out;
}

function namesRead(funcs: readonly FuncDecl[]): Set<string> {
  const out = new Set<string>();
  const visit = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'varref') out.add(x.name);
        }),
      visit,
    );
  for (const f of funcs) f.body.forEach(visit);
  return out;
}

function valuesOf(given: HostDefinitions, wanted: readonly string[], read: ReadonlySet<string>) {
  const values = [...given.values.keys()].filter((n) => wanted.includes(n));
  const covered = new Set(values.map((n) => given.values.get(n)!));
  for (const [name, constant] of given.values)
    if (read.has(constant) && !covered.has(constant)) {
      values.push(name);
      covered.add(constant);
    }
  return values;
}

export function hostSlice(
  given: HostDefinitions,
  used: readonly string[],
  spelled: (declared: string) => string,
  stem: string,
): HostSlice {
  const { module } = given;
  const byName = new Map(module.funcs.map((f) => [f.name, f]));
  const wanted = used.map(authoredOf);
  const functions = wanted.filter((n) => given.functions.has(n));
  const roots = functions.map((n) => byName.get(given.functions.get(n)!)!);
  const reached = reachFrom(module, roots).fns;
  const kept = module.funcs.filter((f) => reached.has(f.name));
  const values = valuesOf(given, wanted, constantsOf(kept));
  const marks = new Map<string, string>();
  const aliases: { readonly mark: string; readonly implementation: string }[] = [];
  functions.forEach((n, i) => {
    const implementation = given.functions.get(n)!;
    if (marks.has(implementation)) aliases.push({ mark: functionMark(i), implementation });
    else marks.set(implementation, functionMark(i));
  });
  const valueNames = new Map<string, string>();
  values.forEach((n, i) => {
    const constant = given.values.get(n)!;
    if (!valueNames.has(constant)) valueNames.set(constant, valueMark(i));
  });
  const renamed = new Map([
    ...functions.map((n, i) => [functionMark(i), spelled(n)] as const),
    ...values.map((n, i) => [valueMark(i), spelled(n)] as const),
  ]);
  const needed = constantsOf(kept);
  for (const c of [...module.consts].reverse())
    if (needed.has(c.name) && c.valueExpr !== undefined) constantsIn(c.valueExpr, needed);
  for (const constant of valueNames.keys()) needed.delete(constant);
  const consts = module.consts.filter((c) => needed.has(c.name));
  const held = namesRead(kept);
  const vars = (module.vars ?? []).filter((v) => held.has(v.name));
  const structs = new Set<string>(reachFrom({ ...module, funcs: kept, vars }, kept).refs.structs);
  for (const c of consts) typeStructNames(c.type, structs);
  for (const name of structs)
    for (const field of module.structs.find((s) => s.name === name)?.fields ?? [])
      typeStructNames(field.type, structs);
  const apart = renamedApart(
    {
      ...module,
      funcs: kept,
      consts,
      vars,
      structs: module.structs.filter((s) => structs.has(s.name)),
    },
    { stem, functions: marks, values: valueNames },
  );
  const copies = aliases.map(({ mark, implementation }) => ({
    ...apart.funcs.find((f) => f.name === marks.get(implementation))!,
    name: mark,
  }));
  const bindings: BindingDecl[] = values.map((n, i) => ({
    group: 0,
    binding: i,
    name: valueMark(i),
    space: 'uniform',
    owner: 'host',
    type: module.consts.find((c) => c.name === given.values.get(n))!.type,
  }));
  return {
    module: { ...apart, funcs: [...apart.funcs, ...copies], bindings },
    renamed,
    functions,
    values,
  };
}
