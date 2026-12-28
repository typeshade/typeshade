import type { Expr, FuncDecl, ModuleDecl, ModuleVarDecl, Stmt, StructDecl } from '../ir/index.js';
import { checkFacts, isCheckCall } from '../check-message.js';
import { eachExpr, eachStmtExpr, mapStmtExpr } from '../ir/visit.js';
import { mapExpr } from './opt/ir-transform.js';
import { namesInModule } from './fresh-names.js';
import { recursiveGroups } from './recursion/groups.js';
import { ArrayBoxes } from './recursion/frames.js';
import { lowerGroup } from './recursion/machine.js';

export { cycleMembers, cycleOf, hasMachineShape, writtenLoopOf } from './recursion/written.js';
export { RecursionRefusal } from './recursion/frames.js';

export interface RecursionInput extends Partial<ModuleDecl> {
  readonly funcs: readonly FuncDecl[];
  readonly vars: readonly ModuleVarDecl[];
  readonly structs: readonly StructDecl[];
  readonly reserved?: readonly string[];
}

export interface RecursionOutput {
  readonly funcs: readonly FuncDecl[];
  readonly vars: readonly ModuleVarDecl[];
  readonly structs: readonly StructDecl[];
}

function highestSite(funcs: readonly FuncDecl[]): number {
  let top = -1;
  const scan = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (isCheckCall(x)) top = Math.max(top, checkFacts(x).site);
        }),
      scan,
    );
  for (const f of funcs) f.body.forEach(scan);
  return top;
}

export function lowerRecursion(m: RecursionInput): RecursionOutput {
  const groups = recursiveGroups(m.funcs);
  if (groups.length === 0) return { funcs: m.funcs, vars: m.vars, structs: m.structs };
  const taken = namesInModule({ consts: [], bindings: [], ...m });
  for (const name of m.reserved ?? []) taken.add(name);
  const fresh = (base: string): string => {
    let name = base;
    for (let n = 1; taken.has(name); n++) name = `${base}${n}`;
    taken.add(name);
    return name;
  };
  let site = highestSite(m.funcs);
  const nextSite = (): number => ++site;
  const boxes = new ArrayBoxes(fresh);
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const replaced = new Map<string, FuncDecl>();
  const added: FuncDecl[] = [];
  const vars: ModuleVarDecl[] = [];
  for (const members of groups) {
    const lowered = lowerGroup(members, structs, fresh, boxes, nextSite);
    for (const [name, decl] of lowered.funcs) replaced.set(name, decl);
    added.push(...lowered.added);
    vars.push(...lowered.vars);
  }
  const relink = (e: Expr): Expr => {
    if (e.op === 'call' && e.declRef !== undefined && replaced.has(e.fn))
      return { ...e, declRef: replaced.get(e.fn)! };
    return e;
  };
  const funcs = m.funcs.map((f) => {
    const own = replaced.get(f.name);
    if (own !== undefined) return own;
    return { ...f, body: f.body.map((s) => mapStmtExpr(s, (e) => mapExpr(e, relink))) };
  });
  return {
    funcs: [...funcs, ...added],
    vars: [...m.vars, ...vars],
    structs: [...m.structs, ...boxes.decls()],
  };
}
