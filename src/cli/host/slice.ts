import { authoredOf } from '../../core/host-spelling.js';
import type { HostDefinitions } from '../../core/host-definitions.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { mapExpr, mapStmt } from '../../core/passes/opt/ir-transform.js';
import type { BindingDecl, Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/index.js';
import { typeStructNames } from '../../core/ir/collect-refs.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';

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

function withCalls(f: FuncDecl, rename: (e: Expr) => Expr): FuncDecl {
  const stmt = (s: Stmt): Stmt => mapStmt(s, (e) => mapExpr(e, rename));
  return { ...f, body: f.body.map(stmt) };
}

export function hostSlice(
  given: HostDefinitions,
  used: readonly string[],
  spelled: (declared: string) => string,
): HostSlice {
  const { module } = given;
  const byName = new Map(module.funcs.map((f) => [f.name, f]));
  const wanted = used.map(authoredOf);
  const functions = wanted.filter((n) => given.functions.has(n));
  const roots = functions.map((n) => byName.get(given.functions.get(n)!)!);
  const reached = reachFrom(module, roots).fns;
  const kept = module.funcs.filter((f) => reached.has(f.name));
  const read = constantsOf(kept);
  const values = [...given.values.keys()].filter(
    (n) => wanted.includes(n) || read.has(given.values.get(n)!),
  );
  const valueNames = new Map(values.map((n, i) => [given.values.get(n)!, valueMark(i)]));
  const functionNames = new Map(
    functions.map((n, i) => [given.functions.get(n)!, functionMark(i)]),
  );
  const renamed = new Map([
    ...functions.map((n, i) => [functionMark(i), spelled(n)] as const),
    ...values.map((n, i) => [valueMark(i), spelled(n)] as const),
  ]);
  const rename = (e: Expr): Expr => {
    if (e.op === 'constref' && valueNames.has(e.name))
      return { op: 'varref', type: e.type, name: valueNames.get(e.name)! };
    if (e.op === 'call' && functionNames.has(e.fn)) return { ...e, fn: functionNames.get(e.fn)! };
    return e;
  };
  const funcs = kept.map((f) => ({
    ...withCalls(f, rename),
    name: functionNames.get(f.name) ?? f.name,
  }));
  const bindings: BindingDecl[] = values.map((n, i) => ({
    group: 0,
    binding: i,
    name: valueMark(i),
    space: 'uniform',
    owner: 'host',
    type: module.consts.find((c) => c.name === given.values.get(n))!.type,
  }));
  const needed = constantsOf(funcs);
  for (const c of [...module.consts].reverse())
    if (needed.has(c.name) && c.valueExpr !== undefined) constantsIn(c.valueExpr, needed);
  const consts = module.consts.filter((c) => needed.has(c.name));
  const structs = new Set<string>(reachFrom({ ...module, funcs: kept }, kept).refs.structs);
  for (const c of consts) typeStructNames(c.type, structs);
  for (const name of structs)
    for (const field of module.structs.find((s) => s.name === name)?.fields ?? [])
      typeStructNames(field.type, structs);
  return {
    module: {
      ...module,
      funcs,
      bindings,
      consts,
      structs: module.structs.filter((s) => structs.has(s.name)),
      vars: module.vars ?? [],
    },
    renamed,
    functions,
    values,
  };
}
