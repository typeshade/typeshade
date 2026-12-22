import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { LoweringScope } from '../context.js';
import { celledIn } from '../function-values/cells/registry.js';

export interface HeldCopy {
  readonly owner: string;
  readonly parts: ReadonlySet<string>;
  readonly refuse: () => void;
}

const held = new WeakMap<ts.SourceFile, HeldCopy[]>();

export function noteHeldCopy(sourceFile: ts.SourceFile, copy: HeldCopy): void {
  held.set(sourceFile, [...(held.get(sourceFile) ?? []), copy]);
}

export function partsOf(type: ShaderType, scope: LoweringScope): ReadonlySet<string> {
  const parts = new Set<string>();
  const take = (t: ShaderType): void => {
    if ((t.kind !== 'struct' && t.kind !== 'array') || parts.has(typeKey(t))) return;
    parts.add(typeKey(t));
    if (t.kind === 'array') take(t.elem);
    else for (const f of scope.structByName(t.name)?.fields ?? []) take(f.type);
  };
  take(type);
  return parts;
}

export type Step = string | undefined;

export interface Place {
  readonly root: string | undefined;
  readonly owners: readonly string[];
  readonly steps: readonly Step[];
  readonly isExact: boolean;
  readonly site?: ts.Node | undefined;
}

export function placeOf(e: Expr): Place {
  const owners: string[] = [];
  const steps: Step[] = [];
  let at = e;
  while (at.op === 'member' || at.op === 'index') {
    if (at.op === 'member') steps.unshift(at.field);
    else steps.unshift(at.idx.op === 'lit' ? String(at.idx.value) : undefined);
    at = at.base;
    owners.push(typeKey(at.type));
  }
  const root = at.op === 'varref' || at.op === 'param' ? at.name : undefined;
  return { root, owners, steps, isExact: true };
}

export const paramsOf = (
  call: Expr & { readonly op: 'call' },
  funcs: ReadonlyMap<string, FuncDecl>,
): FuncDecl['params'] =>
  (funcs.get(call.fn) ?? (call.declRef as FuncDecl | undefined))?.params ?? [];

export function eachWrite(
  body: readonly Stmt[],
  funcs: ReadonlyMap<string, FuncDecl>,
  onWrite: (place: Place) => void,
  onCall: (callee: string) => void = () => undefined,
): void {
  const visit = (e: Expr): void => {
    if (e.op !== 'call') return;
    onCall(e.fn);
    const params = paramsOf(e, funcs);
    e.args.forEach((a, i) => {
      if (params[i]?.mode !== 'inout') return;
      const place = placeOf(a);
      onWrite({ ...place, owners: [typeKey(a.type), ...place.owners], isExact: false });
    });
  };
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' || s.s === 'assignOp') onWrite(placeOf(s.target));
    eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
  };
  body.forEach(walk);
}

export function ownStorage(f: FuncDecl): ReadonlySet<string> {
  const own = new Set(f.params.map((p) => p.name));
  const walk = (s: Stmt): void => {
    if (s.s === 'var' || s.s === 'let') own.add(s.name);
    eachStmtExpr(s, () => undefined, walk);
  };
  f.body.forEach(walk);
  for (const celled of celledIn(f.name).keys()) own.delete(celled);
  return own;
}

export function sharedPartsWrittenBy(
  start: string,
  funcs: ReadonlyMap<string, FuncDecl>,
): ReadonlySet<string> {
  const written = new Set<string>();
  const seen = new Set<string>();
  const queue = [start];
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    const f = funcs.get(name);
    if (f === undefined || seen.has(name)) continue;
    seen.add(name);
    const own = ownStorage(f);
    eachWrite(
      f.body,
      funcs,
      ({ root, owners }) => {
        if (root === undefined || !own.has(root)) for (const t of owners) written.add(t);
      },
      (callee) => queue.push(callee),
    );
  }
  return written;
}

export function settleHeldCopies(sourceFile: ts.SourceFile, funcs: readonly FuncDecl[]): void {
  const copies = held.get(sourceFile) ?? [];
  held.delete(sourceFile);
  if (copies.length === 0) return;
  const byName = new Map(funcs.map((f) => [f.name, f]));
  for (const copy of copies) {
    const written = sharedPartsWrittenBy(copy.owner, byName);
    if ([...copy.parts].some((p) => written.has(p))) copy.refuse();
  }
}
