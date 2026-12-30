import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { isBuiltUnion } from './union-slots.js';
import type { OnePlace } from './given-back.js';
import { partIn } from './given-steps.js';
import { isOrderedSelect } from './ordered-select.js';
import { sameBranchAs } from './written-branch.js';
import { argumentsOf, inRunOrder } from './argument-order.js';
import type { Child } from './arguments.js';
import {
  defaultOf,
  hasLateDefault,
  withDefaults,
  givenOf,
  writtenByDefaults,
} from './late-defaults.js';
import { indexParts } from './old-objects.js';
import { readsAnOldObject } from './old-reads.js';
import { runsFirst } from './moved.js';
import { afterItsOperands, heldAcross, runMoved } from './run-moved.js';
import { pendingIn, runsAhead, runsInArm, writesAfterEach } from './pending.js';
import {
  NONE,
  hasOwnEffect,
  hasEffect,
  effectsIn,
  readsAny,
  isPlace,
  type Call,
  type Fn,
} from './writes.js';
import { fresh, bind, keepObject, same } from './names.js';
import { runInItsArm, type ArmPlace } from './arm-places.js';
import { runsTheRight } from './short-circuit.js';
import { chosenInto, runsInAnArm } from './match-arms.js';
import { choiceFor, writtenAs } from './receiver-choice.js';

function seqList(
  children: readonly Child[],
  out: Stmt[],
  fn: Fn,
  after: ReadonlySet<string> = NONE,
): Expr[] {
  const later = writesAfterEach(
    children.map((c) => c.expr),
    after,
    fn,
  );
  return children.map((c, i) => {
    if (c.heldUntil !== undefined) return keepObject(seqExpr(c.expr, out, false, fn), out, fn);
    if (c.keptObject) return keepObject(seqObject(c.expr, out, fn), out, fn);
    const written = new Set([...later[i]!, ...(c.writtenLater ?? NONE)]);
    if (c.givenBack)
      return seqGivenBack(c.givenBack, new Set([...written, ...effectsIn(c.expr, fn)]), out, fn);
    if (c.place) return seqPlace(c.expr, out, fn, written);
    let r = seqExpr(c.expr, out, false, fn);
    if (!c.live && readsAny(r, later[i]!, fn)) r = bind(r, out, fn);
    return r;
  });
}

const seqObject = (e: Expr, out: Stmt[], fn: Fn): Expr =>
  readsAnOldObject(e, fn) ? seqExpr(e, out, false, fn) : seqPlace(e, out, fn, NONE);

function seqArguments(
  call: Call,
  out: Stmt[],
  fn: Fn,
  children: readonly Child[] = argumentsOf(call, fn),
): Expr[] {
  if (!hasLateDefault(call.args)) return seqList(children, out, fn);
  const taken = seqList(givenOf(children), out, fn, writtenByDefaults(children, fn));
  const order = inRunOrder(children);
  const waiting = withDefaults(children, taken);
  const values = seqList(
    order.map((i) => waiting[i]!),
    out,
    fn,
  );
  return children.map(({ isLiveUnless }, i) => {
    const value = values[order.indexOf(i)]!;
    const by = waiting.find(({ expr }) => defaultOf(expr) === isLiveUnless)?.expr;
    if (isLiveUnless === undefined || by?.op !== 'select') return value;
    const live = waiting[i]!.expr;
    return { op: 'select', type: live.type, cond: by.cond, ifTrue: live, ifFalse: value };
  });
}

function nodeOf(given: Exclude<OnePlace, { is: 'the place' }>): Expr {
  if (given.is === 'given by a call') return given.call;
  return given.is === 'a part' ? given.part : given.union;
}

function seqGivenBack(
  given: OnePlace,
  writtenLater: ReadonlySet<string>,
  out: Stmt[],
  fn: Fn,
): Expr {
  if (given.is === 'the place') return seqPlace(given.place, out, fn, writtenLater);
  runMoved(runsFirst(nodeOf(given)), out, fn);
  if (given.is === 'given by a call') return seqGivingCall(given, writtenLater, out, fn);
  const object = seqGivenBack(given.of, writtenLater, out, fn);
  if (given.is === 'a part') return { ...given.part, base: object };
  const { union, slot } = given;
  return { ...union, args: union.args.map((arg) => (arg === slot ? object : arg)) };
}

function seqGivingCall(
  { call, argument, path, of }: Extract<OnePlace, { is: 'given by a call' }>,
  writtenLater: ReadonlySet<string>,
  out: Stmt[],
  fn: Fn,
): Expr {
  const children = argumentsOf(call, fn);
  const given = argument === undefined ? undefined : children[argument]!;
  const isTakenEarly = given === undefined || given.keptObject || given.heldUntil !== undefined;
  const early = isTakenEarly ? seqGivenBack(of, writtenLater, out, fn) : undefined;
  const asked =
    early === undefined
      ? children.map((c) => (c === given ? { expr: c.expr, givenBack: of, writtenLater } : c))
      : argumentsOf({ ...call, args: call.args.map((a, i) => (i === argument ? early : a)) }, fn);
  const args = seqArguments(call, out, fn, asked);
  if (hasOwnEffect(call, fn)) bind({ ...call, args }, out, fn);
  return partIn(early ?? args[argument!]!, path);
}

const eachPlaceIn = (e: Expr, take: (place: Expr) => Expr): Expr =>
  isPlace(e) || e.op === 'select' ? take(e) : mapChildren(e, (c) => eachPlaceIn(c, take));

export function seqPlace(p: Expr, out: Stmt[], fn: Fn, after: ReadonlySet<string>): Expr {
  if (p.op === 'construct') {
    const hasSlots: boolean = isBuiltUnion(p);
    const args = hasSlots
      ? p.args.map((arg) => eachPlaceIn(arg, (place) => seqPlace(place, out, fn, after)))
      : p.args.map((arg, i) => (i === 0 ? seqPlace(arg, out, fn, after) : arg));
    return same(args, p.args) ? p : { ...p, args };
  }
  if (p.op === 'select') {
    const conditional = [p.ifTrue, p.ifFalse].flatMap((arm) => runsAhead(arm, fn));
    const asked = heldAcross(seqExpr(p.cond, out, false, fn), conditional, out, fn);
    const inArm = (arm: Expr): ArmPlace => {
      const ahead: Stmt[] = [];
      return { ahead, place: seqPlace(arm, ahead, fn, after) };
    };
    const arms: [ArmPlace, ArmPlace] = [inArm(p.ifTrue), inArm(p.ifFalse)];
    const runsInside = arms.some(({ ahead }) => ahead.length > 0);
    const cond = runsInside || readsAny(asked, after, fn) ? bind(asked, out, fn) : asked;
    const [ifTrue, ifFalse] = runsInside
      ? runInItsArm({ ...p, cond }, arms, out, fn)
      : [arms[0].place, arms[1].place];
    return { ...p, cond, ifTrue, ifFalse };
  }
  const idxs: Expr[] = [];
  const collect = (e: Expr): void => {
    runMoved(runsFirst(e), out, fn);
    if (e.op === 'member') collect(e.base);
    else if (e.op === 'index') {
      collect(e.base);
      idxs.push(e.idx);
    } else if (e.op === 'varref') runMoved([e.name], out, fn);
  };
  collect(p);
  if (idxs.length === 0) return p;
  const next = seqList(
    idxs.map((expr) => ({ expr })),
    out,
    fn,
    after,
  );
  let k = 0;
  const rebuild = (e: Expr): Expr => {
    if (e.op === 'member') {
      const base = rebuild(e.base);
      return base === e.base ? e : { ...e, base };
    }
    if (e.op === 'index') {
      const base = rebuild(e.base);
      const idx = next[k++]!;
      return base === e.base && idx === e.idx ? e : { ...e, base, idx };
    }
    return e;
  };
  return rebuild(p);
}

export function seqExpr(e: Expr, out: Stmt[], whole: boolean, fn: Fn): Expr {
  if (!hasEffect(e, fn) && pendingIn(e, fn).length === 0) return e;
  if (whole) return seqNode(e, out, true, fn);
  let done = fn.done.get(out);
  if (done === undefined) fn.done.set(out, (done = new Map()));
  const hit = done.get(e);
  if (hit !== undefined) return hit;
  const r = seqNode(e, out, false, fn);
  done.set(e, r);
  return r;
}

function seqNode(node: Expr, out: Stmt[], whole: boolean, fn: Fn): Expr {
  const e = afterItsOperands(node, out, fn);
  switch (e.op) {
    case 'varref':
      runMoved([e.name], out, fn);
      return e;
    case 'call': {
      const args = seqArguments(e, out, fn);
      const call: Call = same(args, e.args) ? e : { ...e, args };
      if (whole || !hasOwnEffect(e, fn)) return call;
      return bind(call, out, fn);
    }
    case 'binop':
    case 'compare': {
      const [a, b] = seqList([{ expr: e.a }, { expr: e.b }], out, fn);
      return a === e.a && b === e.b ? e : { ...e, a: a!, b: b! };
    }
    case 'unop': {
      const [a] = seqList([{ expr: e.a }], out, fn);
      return a === e.a ? e : { ...e, a: a! };
    }
    case 'construct': {
      const choice = choiceFor(e, fn);
      if (choice !== undefined) return seqExpr(choice, out, whole, fn);
      const args = seqList(
        e.args.map((expr) => ({ expr })),
        out,
        fn,
      );
      return same(args, e.args) ? e : { ...e, args };
    }
    case 'member': {
      if (isPlace(e) && !readsAnOldObject(e, fn)) return seqPlace(e, out, fn, NONE);
      const [base] = seqList([{ expr: e.base }], out, fn);
      return base === e.base ? e : { ...e, base: base! };
    }
    case 'index': {
      if (isPlace(e) && !readsAnOldObject(e, fn)) return seqPlace(e, out, fn, NONE);
      const [base, idx] = seqList(indexParts(e, fn), out, fn);
      return base === e.base && idx === e.idx ? e : { ...e, base: base!, idx: idx! };
    }
    case 'logical': {
      const a = heldAcross(seqExpr(e.a, out, false, fn), runsAhead(e.b, fn), out, fn);
      if (!runsInArm(e.b, fn)) return a === e.a ? e : { ...e, a };
      const name = fresh(fn);
      out.push({ s: 'var', name, type: e.type, init: a });
      const t: Expr = { op: 'varref', type: e.type, name };
      const body: Stmt[] = [];
      assignInto(t, e.b, body, fn);
      const cond = runsTheRight(e.lop, t);
      const branch: Stmt = { s: 'if', arms: [{ cond, body }] };
      fn.built.set(branch, 'short-circuit');
      out.push(branch);
      return t;
    }
    case 'select': {
      if (isOrderedSelect(e) || e.cond.type.kind === 'vec') {
        const [ifFalse, ifTrue, cond] = seqList(
          [{ expr: e.ifFalse }, { expr: e.ifTrue }, { expr: e.cond }],
          out,
          fn,
        );
        return cond === e.cond && ifTrue === e.ifTrue && ifFalse === e.ifFalse
          ? e
          : { ...e, cond: cond!, ifTrue: ifTrue!, ifFalse: ifFalse! };
      }
      const asked = seqExpr(e.cond, out, false, fn);
      const arms = [...runsAhead(e.ifTrue, fn), ...runsAhead(e.ifFalse, fn)];
      const cond = heldAcross(asked, arms, out, fn);
      if (!runsInArm(e.ifTrue, fn) && !runsInArm(e.ifFalse, fn)) {
        return cond === e.cond ? e : { ...e, cond };
      }
      const name = fresh(fn);
      out.push({ s: 'var', name, type: e.type });
      const t: Expr = { op: 'varref', type: e.type, name };
      const then: Stmt[] = [];
      const otherwise: Stmt[] = [];
      assignInto(t, e.ifTrue, then, fn);
      assignInto(t, e.ifFalse, otherwise, fn);
      const branch = sameBranchAs<Stmt>(e, {
        s: 'if',
        arms: [{ cond, body: then }],
        elseBody: otherwise,
      });
      fn.built.set(branch, writtenAs(e));
      out.push(branch);
      return t;
    }
    case 'matchExpr': {
      const read = seqExpr(e.scrutinee, out, false, fn);
      const arms = [...e.cases.map(([, v]) => v), e.default].flatMap((v) => runsAhead(v, fn));
      const scrutinee = heldAcross(read, arms, out, fn);
      if (runsInAnArm(e, fn)) return chosenInto({ ...e, scrutinee }, out, fn);
      return scrutinee === e.scrutinee ? e : { ...e, scrutinee };
    }
    default:
      return e;
  }
}

function assignInto(t: Expr, e: Expr, out: Stmt[], fn: Fn): void {
  const expr = seqExpr(e, out, true, fn);
  const span = expr.op === 'call' ? expr.span : undefined;
  out.push(
    span !== undefined ? { s: 'assign', target: t, expr, span } : { s: 'assign', target: t, expr },
  );
}
