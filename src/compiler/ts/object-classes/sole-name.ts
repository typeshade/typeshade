import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { celledIn } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import type { StructLookup } from '../optional/values.js';
import { keepsAnArgument } from './kept-argument.js';
import { paramsOf, placeOf } from './written-while-held.js';

export interface Lowered {
  readonly funcs: ReadonlyMap<string, FuncDecl>;
  readonly structs: StructLookup;
}

export const isStructOrArray = (t: ShaderType): boolean =>
  t.kind === 'struct' || t.kind === 'array';

const CAPTURED = /^(?:ObjectLiteral(?:In)?_\w+?_)?captured_/;

function contains(type: ShaderType, part: ShaderType, structs: StructLookup): boolean {
  const wanted = typeKey(part);
  const seen = new Set<string>();
  const within = (t: ShaderType): boolean => {
    if (!isStructOrArray(t) || seen.has(typeKey(t))) return false;
    seen.add(typeKey(t));
    if (typeKey(t) === wanted) return true;
    if (t.kind === 'array') return within(t.elem);
    if (t.kind !== 'struct') return false;
    const decl = structs(t.name);
    return decl === undefined || decl.fields.some((f) => !CAPTURED.test(f.name) && within(f.type));
  };
  return within(type);
}

function eachStmt(body: readonly Stmt[], visit: (s: Stmt) => void): void {
  for (const s of body) {
    visit(s);
    eachStmtExpr(
      s,
      () => undefined,
      (b) => eachStmt([b], visit),
    );
  }
}

const isPlace = (e: Expr): boolean =>
  e.op === 'member' || e.op === 'index' || e.op === 'varref' || e.op === 'param';

interface Given {
  readonly isKept: boolean;
  readonly handedTo: readonly { readonly f: FuncDecl; readonly name: string }[];
}

function whereItGoes(f: FuncDecl, name: string, lowered: Lowered): Given {
  const handedTo: { f: FuncDecl; name: string }[] = [];
  let isKept = celledIn(f.name).has(name);
  const isIt = (e: Expr): boolean =>
    isPlace(e) && isStructOrArray(e.type) && placeOf(e).root === name;
  const hand = (call: Expr & { readonly op: 'call' }, at: number): void => {
    const callee = lowered.funcs.get(call.fn);
    const param = callee?.params[at];
    if (callee === undefined || param === undefined || callee.body.length === 0) isKept = true;
    else handedTo.push({ f: callee, name: param.name });
  };
  const visit = (e: Expr): Expr => {
    if (isIt(e)) isKept = true;
    else if (e.op === 'member' || e.op === 'index') visitPlace(e);
    else if (e.op === 'call')
      e.args.forEach((a, i) => {
        if (!isIt(a)) visit(a);
        else {
          hand(e, i);
          visitPlace(a);
        }
      });
    else if (e.op === 'construct' && e.type.kind === 'struct') {
      const fields = lowered.structs(e.type.name)?.fields ?? [];
      e.args.forEach((a, i) => {
        if (!CAPTURED.test(fields[i]?.name ?? '')) visit(a);
      });
    } else mapChildren(e, visit);
    return e;
  };
  const visitPlace = (e: Expr): void => {
    if (e.op === 'index') visit(e.idx);
    if (e.op !== 'member' && e.op !== 'index') return;
    if (isPlace(e.base)) visitPlace(e.base);
    else visit(e.base);
  };
  eachStmt(f.body, (s) => {
    if (s.s === 'assign' || s.s === 'assignOp') {
      visitPlace(s.target);
      visit(s.expr);
    } else eachStmtExpr(s, visit, () => undefined);
  });
  return { isKept, handedTo };
}

export function isGivenAway(f: FuncDecl, name: string, lowered: Lowered): boolean {
  const seen = new Set<string>();
  const queue = [{ f, name }];
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    const key = `${at.f.name} ${at.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const { isKept, handedTo } = whereItGoes(at.f, at.name, lowered);
    if (isKept) return true;
    queue.push(...handedTo);
  }
  return false;
}

export function isNewObject(e: Expr, lowered: Lowered): boolean {
  if (!isStructOrArray(e.type)) return true;
  if (e.op === 'lit') return true;
  if (e.op !== 'construct' && e.op !== 'call') return false;
  if (!e.args.every((a) => isNewObject(a, lowered))) return false;
  if (e.op === 'construct') return true;
  const maker = lowered.funcs.get(e.fn);
  return (
    maker !== undefined &&
    classFunctionOf(maker)?.kind === 'ctor' &&
    !keepsAnArgument(e.fn, lowered.funcs, (t) => contains(t, e.type, lowered.structs))
  );
}

export function isBuiltHere(f: FuncDecl, name: string, lowered: Lowered): boolean {
  if (celledIn(f.name).has(name)) return false;
  let declared = false;
  let isNew = true;
  const take = (e: Expr | undefined): void => {
    if (e !== undefined && !isNewObject(e, lowered)) isNew = false;
  };
  const visit = (e: Expr): Expr => {
    if (e.op === 'call') {
      const params = paramsOf(e, lowered.funcs);
      e.args.forEach((a, i) => {
        if (params[i]?.mode !== 'inout' || placeOf(a).root !== name) return;
        const stored = e.args.some(
          (b, j) =>
            j !== i && !isNewObject(b, lowered) && contains(a.type, b.type, lowered.structs),
        );
        if (stored) isNew = false;
      });
    }
    return mapChildren(e, visit);
  };
  eachStmt(f.body, (s) => {
    if ((s.s === 'let' || s.s === 'var') && s.name === name) {
      declared = true;
      take(s.s === 'let' ? s.expr : s.init);
    }
    if (s.s === 'assign' && placeOf(s.target).root === name) take(s.expr);
    eachStmtExpr(
      s,
      (e) => void visit(e),
      () => undefined,
    );
  });
  return declared && isNew;
}

export const isSoleName = (f: FuncDecl, name: string, lowered: Lowered): boolean =>
  isBuiltHere(f, name, lowered) && !isGivenAway(f, name, lowered);
