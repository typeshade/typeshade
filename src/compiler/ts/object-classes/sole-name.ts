import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { celledIn } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { keepsAnArgument } from './kept-argument.js';
import {
  captureOf,
  isStructOrArray,
  usesOf,
  type Lowered,
  type Named,
  type Use,
} from './known-uses.js';

export const SELF = 'self_';

export const cellKey = (f: FuncDecl, name: string): string => `${f.name} ${name}`;

function isInOtherCell({ f, name }: Named, lowered: Lowered): boolean {
  const cell = celledIn(f.name).get(name);
  return cell !== undefined && cell.site !== lowered.ownCell;
}

interface Reached {
  readonly at: Named;
  readonly isResultDropped: boolean;
  readonly uses: readonly Use[];
}

function everyUse(start: Named, lowered: Lowered): readonly Reached[] {
  const seen = new Set<string>();
  const reached: Reached[] = [];
  const queue = [{ at: start, isResultDropped: false }];
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    const { at, isResultDropped } = next;
    const key = `${cellKey(at.f, at.name)} ${String(isResultDropped)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const uses = usesOf(at, lowered);
    reached.push({ at, isResultDropped, uses });
    for (const u of uses) {
      if (u.kind === 'handed') queue.push({ at: u.to, isResultDropped: u.isResultDropped });
      if (u.kind === 'captured')
        queue.push(...u.by.map((by) => ({ at: by, isResultDropped: false })));
    }
  }
  return reached;
}

export type Giving = 'not' | 'in the result' | 'away';

export function givingOf(f: FuncDecl, name: string, lowered: Lowered): Giving {
  let isReturned = false;
  for (const { at, isResultDropped, uses } of everyUse({ f, name }, lowered)) {
    if (isInOtherCell(at, lowered)) return 'away';
    if (uses.some((u) => u.kind === 'not understood')) return 'away';
    if (isResultDropped || !uses.some((u) => u.kind === 'returned')) continue;
    if (at.f !== f || at.name !== name) return 'away';
    isReturned = true;
  }
  return isReturned ? 'in the result' : 'not';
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

function takesOld(f: FuncDecl, name: string, lowered: Lowered, proof: Proof): boolean {
  return everyUse({ f, name }, lowered).some(({ at, uses }) => {
    const known = at.f === f ? { ...proof, f } : { ...proof, handed: new Set<string>(), f: at.f };
    return uses.some((u) => u.kind === 'filled' && !isNewObject(u.value, lowered, known));
  });
}

export function takesOldObject(f: FuncDecl, name: string, lowered: Lowered): boolean {
  return takesOld(f, name, lowered, NOTHING_KNOWN);
}

function isLookedAt(to: Named, lowered: Lowered): boolean {
  return everyUse(to, lowered).every(
    ({ at, uses }) =>
      !isInOtherCell(at, lowered) &&
      uses.every((u) => u.kind === 'number' || u.kind === 'handed' || u.kind === 'filled'),
  );
}

function movesOnce(f: FuncDecl, name: string, lowered: Lowered): boolean {
  const uses = usesOf({ f, name }, lowered);
  const isMove = (u: Use): boolean =>
    u.kind === 'not understood' ||
    u.kind === 'returned' ||
    (u.kind === 'handed' && !isLookedAt(u.to, lowered));
  const moves = uses.filter(isMove);
  const [move] = moves;
  if (move === undefined || moves.length !== 1) return false;
  const declared = uses.filter((u) => u.kind === 'declared');
  const loop = declared[0]?.loop ?? 0;
  return (
    declared.length <= 1 &&
    move.loop === loop &&
    uses.every((u) => u === move || (u.kind !== 'captured' && u.at <= move.at))
  );
}

const movedParams = (maker: FuncDecl, lowered: Lowered): ReadonlySet<string> =>
  new Set(maker.params.map((p) => p.name).filter((name) => movesOnce(maker, name, lowered)));

function contains(type: ShaderType, part: ShaderType, lowered: Lowered): boolean {
  const wanted = typeKey(part);
  const seen = new Set<string>();
  const inside = (t: ShaderType): boolean => {
    if (!isStructOrArray(t) || seen.has(typeKey(t))) return false;
    seen.add(typeKey(t));
    if (typeKey(t) === wanted) return true;
    if (t.kind === 'array') return inside(t.elem);
    if (t.kind !== 'struct') return false;
    const decl = lowered.structs(t.name);
    return (
      decl === undefined ||
      decl.fields.some((f) => captureOf(t.name, f.name, lowered) === undefined && inside(f.type))
    );
  };
  return inside(type);
}

export function isNewObject(e: Expr, lowered: Lowered, proof: Proof = NOTHING_KNOWN): boolean {
  if (!isStructOrArray(e.type) || e.op === 'lit') return true;
  if (e.op === 'param' || e.op === 'varref')
    return proof.handed.has(e.name) || isMovedNewObject(e.name, lowered, proof);
  if (e.op === 'construct') {
    const struct = e.type.kind === 'struct' ? e.type.name : undefined;
    const fields = struct === undefined ? [] : (lowered.structs(struct)?.fields ?? []);
    const isCopy = (i: number): boolean =>
      struct !== undefined && captureOf(struct, fields[i]?.name ?? '', lowered) !== undefined;
    return e.args.every((a, i) => isCopy(i) || isNewObject(a, lowered, proof));
  }
  if (e.op !== 'call') return false;
  const maker = lowered.funcs.get(e.fn);
  if (maker === undefined || proof.open.has(e.fn)) return false;
  const isDropped = (i: number): boolean => {
    const param = maker.params[i]?.name;
    return param !== undefined && givingOf(maker, param, lowered) === 'not';
  };
  if (!e.args.every((a, i) => isNewObject(a, lowered, proof) || isDropped(i))) return false;
  const inMaker = { ...within(proof, e.fn), handed: movedParams(maker, lowered), f: undefined };
  if (classFunctionOf(maker)?.kind !== 'ctor') return givesNewObject(maker, lowered, inMaker);
  return (
    isBuiltHere(maker, SELF, lowered, inMaker) &&
    !keepsAnArgument(e.fn, lowered.funcs, (t) => contains(t, e.type, lowered))
  );
}

function givesNewObject(maker: FuncDecl, lowered: Lowered, proof: Proof): boolean {
  const given: Expr[] = [];
  const walk = (s: Stmt): void => {
    if (s.s === 'return' && s.expr !== undefined) given.push(s.expr);
    eachStmtExpr(s, () => undefined, walk);
  };
  maker.body.forEach(walk);
  return given.length > 0 && given.every((e) => isNewObject(e, lowered, { ...proof, f: maker }));
}

function isMovedNewObject(name: string, lowered: Lowered, proof: Proof): boolean {
  const { f } = proof;
  if (f === undefined || proof.open.has(cellKey(f, name))) return false;
  if (!movesOnce(f, name, lowered)) return false;
  return isBuiltHere(f, name, lowered, within(proof, cellKey(f, name)));
}

export function isBuiltHere(
  f: FuncDecl,
  name: string,
  lowered: Lowered,
  proof: Proof = NOTHING_KNOWN,
): boolean {
  if (isInOtherCell({ f, name }, lowered)) return false;
  const declared = usesOf({ f, name }, lowered).filter((u) => u.kind === 'declared');
  if (declared.length !== 1) return false;
  const isNew = declared.every(
    ({ value }) => value === undefined || isNewObject(value, lowered, { ...proof, f }),
  );
  return isNew && !takesOld(f, name, lowered, proof);
}

export const isSoleName = (f: FuncDecl, name: string, lowered: Lowered): boolean =>
  givingOf(f, name, lowered) === 'not' && isBuiltHere(f, name, lowered);
