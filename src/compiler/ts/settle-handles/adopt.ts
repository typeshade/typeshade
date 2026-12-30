import { compilerStruct } from '../../../core/ir/compiler-structs.js';
import type { ShaderType } from '../../../core/ir/types.js';
import {
  type Expr,
  type FuncDecl,
  type ModuleDecl,
  type ModuleVarDecl,
  type Stmt,
  type StructDecl,
} from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import { reachFrom, type EntryReach } from '../../../core/passes/stage-bindings.js';
import { freeName } from '../function-values/cells/index-names.js';
import type { CollectedStruct } from '../struct-model.js';

export interface AuthoredModule {
  readonly funcs: FuncDecl[];
  readonly structs: CollectedStruct[];
}

export interface Adoption {
  readonly of: ModuleDecl;
  readonly replaced: ReadonlySet<FuncDecl>;
  readonly reserved: Set<string>;
}

function usedOutside(m: ModuleDecl, plain: ModuleDecl): EntryReach {
  const settled = new Set(plain.funcs.map((f) => f.name));
  return reachFrom(
    m,
    m.funcs.filter((f) => !settled.has(f.name)),
  );
}

interface SettledVariables {
  readonly vars: ModuleVarDecl[];
  readonly renamed: ReadonlyMap<string, string>;
}

function settledVariables(
  m: ModuleDecl,
  plain: ModuleDecl,
  isUsedOutside: (name: string) => boolean,
  reserved: Set<string>,
): SettledVariables {
  const left = new Map((plain.vars ?? []).map((v) => [v.name, v]));
  const renamed = new Map<string, string>();
  const vars = (m.vars ?? []).flatMap((v) => {
    const own = left.get(v.name);
    if (own?.type === v.type) return [v];
    if (!isUsedOutside(v.name)) return own === undefined ? [] : [own];
    if (own === undefined) return [v];
    const name = freeName(v.name, reserved);
    renamed.set(v.name, name);
    return [v, { ...own, name }];
  });
  return { vars, renamed };
}

function structsNamedBy(
  funcs: readonly FuncDecl[],
  made: readonly StructDecl[],
): ReadonlySet<string> {
  const fields = new Map(made.map((s) => [s.name, s.fields]));
  const found = new Set<string>();
  const add = (t: ShaderType): void => {
    if (t.kind === 'array') add(t.elem);
    if (t.kind !== 'struct' || found.has(t.name)) return;
    found.add(t.name);
    fields.get(t.name)?.forEach((f) => add(f.type));
  };
  const visit = (s: Stmt): void => {
    if (s.s === 'var') add(s.type);
    eachStmtExpr(s, (e) => eachExpr(e, (x) => add(x.type)), visit);
  };
  for (const f of funcs) {
    [f.ret, ...f.params.map((p) => p.type)].forEach(add);
    f.body.forEach(visit);
  }
  return found;
}

export function adopt(
  { funcs, structs }: AuthoredModule,
  plain: ModuleDecl,
  { of: m, replaced, reserved }: Adoption,
): ModuleVarDecl[] {
  const authored = new Map(m.funcs.map((f) => [f.name, f]));
  const { fns: outside, refs } = usedOutside(m, plain);
  const { vars, renamed } = settledVariables(m, plain, (name) => refs.vars.has(name), reserved);
  const settled = new Map<string, FuncDecl>();
  for (const f of plain.funcs) {
    const known = authored.get(f.name);
    if (known !== undefined && !replaced.has(known)) settled.set(f.name, known);
    else if (known !== undefined && !outside.has(f.name)) settled.set(f.name, known);
    else {
      const name = known === undefined ? f.name : freeName(f.name, reserved);
      const own = { ...f, name };
      settled.set(f.name, own);
      funcs.push(own);
    }
  }
  const expr = (e: Expr): Expr => {
    const inner = mapChildren(e, expr);
    if (inner.op === 'varref' && renamed.has(inner.name))
      return { ...inner, name: renamed.get(inner.name)! };
    const callee = inner.op === 'call' ? settled.get(inner.fn) : undefined;
    return callee === undefined ? inner : ({ ...inner, fn: callee.name, declRef: callee } as Expr);
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, expr, stmt);
  for (const f of plain.funcs) {
    const own = settled.get(f.name)!;
    if (own === authored.get(f.name) && !replaced.has(own)) continue;
    Object.assign(own, { params: f.params, ret: f.ret, body: f.body.map(stmt) });
  }
  const made = plain.structs.slice(m.structs.length);
  const used = structsNamedBy([...settled.values()], made);
  for (const decl of made)
    if (used.has(decl.name))
      structs.push({ decl: compilerStruct(decl), packing: 'wgsl', spelling: 'interface' });
  return vars;
}
