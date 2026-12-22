import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { celledIn } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import type { StructLookup } from '../optional/values.js';
import { TAG_FIELD } from '../tagged/hierarchy.js';
import { movesOnce } from './moved-object.js';
import { keepsAnArgument } from './kept-argument.js';
import { paramsOf, placeOf } from './written-while-held.js';

export interface Lowered {
  readonly funcs: ReadonlyMap<string, FuncDecl>;
  readonly structs: StructLookup;
  readonly captures: ReadonlyMap<string, ReadonlySet<string>>;
  readonly ownCell?: string | undefined;
}

export const cellKey = (f: FuncDecl, name: string): string => `${f.name} ${name}`;

const isInOtherCell = (f: FuncDecl, name: string, lowered: Lowered): boolean =>
  celledIn(f.name).has(name) && lowered.ownCell !== cellKey(f, name);

export const isStructOrArray = (t: ShaderType): boolean =>
  t.kind === 'struct' || t.kind === 'array';

export const SELF = 'self_';

function isCapture(struct: string, field: string, { structs, captures }: Lowered): boolean {
  if (captures.get(struct)?.has(field) === true) return true;
  if (structs(struct)?.fields.some((f) => f.name === TAG_FIELD) !== true) return false;
  return [...captures].some(([literal, fields]) =>
    [...fields].some((f) => field === `${literal}_${f}`),
  );
}

function contains(type: ShaderType, part: ShaderType, lowered: Lowered): boolean {
  const wanted = typeKey(part);
  const seen = new Set<string>();
  const within = (t: ShaderType): boolean => {
    if (!isStructOrArray(t) || seen.has(typeKey(t))) return false;
    seen.add(typeKey(t));
    if (typeKey(t) === wanted) return true;
    if (t.kind === 'array') return within(t.elem);
    if (t.kind !== 'struct') return false;
    const decl = lowered.structs(t.name);
    return (
      decl === undefined ||
      decl.fields.some((f) => !isCapture(t.name, f.name, lowered) && within(f.type))
    );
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
  let isKept = false;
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
      const struct = e.type.name;
      const fields = lowered.structs(struct)?.fields ?? [];
      e.args.forEach((a, i) => {
        if (!isCapture(struct, fields[i]?.name ?? '', lowered)) visit(a);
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
    const isCelled = isInOtherCell(at.f, at.name, lowered);
    if (isKept || isCelled) return true;
    queue.push(...handedTo);
  }
  return false;
}

interface Proof {
  readonly open: ReadonlySet<string>;
  readonly handed: ReadonlySet<string>;
  readonly f?: FuncDecl | undefined;
}

const NOTHING_KNOWN: Proof = { open: new Set(), handed: new Set() };

export const inFunction = (f: FuncDecl): Proof => ({ ...NOTHING_KNOWN, f });

const within = (proof: Proof, key: string): Proof => ({
  ...proof,
  open: new Set([...proof.open, key]),
});

export function isNewObject(e: Expr, lowered: Lowered, proof: Proof = NOTHING_KNOWN): boolean {
  if (!isStructOrArray(e.type) || e.op === 'lit') return true;
  if (e.op === 'param' || e.op === 'varref')
    return proof.handed.has(e.name) || isMovedNewObject(e.name, lowered, proof);
  if (e.op !== 'construct' && e.op !== 'call') return false;
  const struct = e.op === 'construct' && e.type.kind === 'struct' ? e.type.name : undefined;
  const fields = struct === undefined ? [] : (lowered.structs(struct)?.fields ?? []);
  const isCopy = (i: number): boolean =>
    struct !== undefined && isCapture(struct, fields[i]?.name ?? '', lowered);
  const maker = e.op === 'call' ? lowered.funcs.get(e.fn) : undefined;
  const isDropped = (i: number): boolean => {
    const param = maker?.params[i]?.name;
    return maker !== undefined && param !== undefined && !isGivenAway(maker, param, lowered);
  };
  if (!e.args.every((a, i) => isCopy(i) || isNewObject(a, lowered, proof) || isDropped(i)))
    return false;
  if (e.op === 'construct') return true;
  if (maker === undefined || proof.open.has(e.fn)) return false;
  const inMaker = { ...within(proof, e.fn), handed: handedOnce(maker), f: undefined };
  if (classFunctionOf(maker)?.kind !== 'ctor') return givesNewObject(maker, lowered, inMaker);
  return (
    isBuiltHere(maker, SELF, lowered, inMaker) &&
    !keepsAnArgument(e.fn, lowered.funcs, (t) => contains(t, e.type, lowered))
  );
}

function givesNewObject(maker: FuncDecl, lowered: Lowered, proof: Proof): boolean {
  const given: Expr[] = [];
  eachStmt(maker.body, (s) => {
    if (s.s === 'return' && s.expr !== undefined) given.push(s.expr);
  });
  return given.length > 0 && given.every((e) => isNewObject(e, lowered, { ...proof, f: maker }));
}

function isMovedNewObject(name: string, lowered: Lowered, proof: Proof): boolean {
  const { f } = proof;
  if (f === undefined || proof.open.has(cellKey(f, name))) return false;
  if (!movesOnce(f, name)) return false;
  return isBuiltHere(f, name, lowered, within(proof, cellKey(f, name)));
}

function handedOnce(maker: FuncDecl): ReadonlySet<string> {
  const times = new Map<string, number>();
  const visit = (e: Expr): Expr => {
    const isObject = isPlace(e) && isStructOrArray(e.type);
    const { root } = isObject ? placeOf(e) : { root: undefined };
    if (root === undefined) return mapChildren(e, visit);
    times.set(root, (times.get(root) ?? 0) + 1);
    return e;
  };
  eachStmt(maker.body, (s) =>
    eachStmtExpr(
      s,
      (e) => void visit(e),
      () => undefined,
    ),
  );
  return new Set(maker.params.map((p) => p.name).filter((name) => times.get(name) === 1));
}

export function isBuiltHere(
  f: FuncDecl,
  name: string,
  lowered: Lowered,
  known: Proof = NOTHING_KNOWN,
): boolean {
  const proof = { ...known, f };
  if (isInOtherCell(f, name, lowered)) return false;
  let declared = false;
  let isNew = true;
  const take = (e: Expr | undefined): void => {
    if (e !== undefined && !isNewObject(e, lowered, proof)) isNew = false;
  };
  const visit = (e: Expr): Expr => {
    if (e.op === 'call') {
      const params = paramsOf(e, lowered.funcs);
      e.args.forEach((a, i) => {
        if (params[i]?.mode !== 'inout' || placeOf(a).root !== name) return;
        const stored = e.args.some(
          (b, j) => j !== i && !isNewObject(b, lowered, proof) && contains(a.type, b.type, lowered),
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
