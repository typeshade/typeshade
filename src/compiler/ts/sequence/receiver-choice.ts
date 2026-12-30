import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { boolT } from '../../../core/ir/types.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import type { BuiltIf } from '../../../core/passes/uniformity/types.js';
import {
  absentOfReceiver,
  besideInUnit,
  choosesOnReceiver,
  inTheUnitOf,
  isBeforeChoice,
  isShortCircuit,
  readOnReceiver,
} from './moved.js';
import { withBodies } from '../../../core/passes/hoist-in-place/step-in-body.js';
import { runsInArm } from './pending.js';
import { stmtHasEffect, type Fn } from './writes.js';

type Construct = Extract<Expr, { op: 'construct' }>;

const PRESENT: Expr = { op: 'lit', type: boolT, value: true };

export function choiceFor(e: Construct, fn: Fn): Expr | undefined {
  const absent = absentOfReceiver(e);
  const [member, flag] = e.args;
  if (absent === undefined || !runsInArm(member!, fn)) return undefined;
  const { type } = e;
  const there: Expr = { op: 'construct', type, args: [member!, PRESENT] };
  const choice: Expr = { op: 'select', type, cond: flag!, ifTrue: there, ifFalse: absent };
  return readOnReceiver(choice, absent);
}

export const writtenAs = (choice: Expr): BuiltIf =>
  absentOfReceiver(choice) === undefined ? 'conditional' : 'optional-chain';

export function nameChainBranches(funcs: readonly FuncDecl[], built: Fn['built']): void {
  const visit = (s: Stmt): void => {
    if (choosesOnReceiver(s)) built.set(s, 'optional-chain');
    if (s.s === 'if' && isBeforeChoice(s)) built.set(s, 'conditional');
    if (isShortCircuit(s)) built.set(s, 'short-circuit');
    eachStmtExpr(s, () => {}, visit);
  };
  for (const f of funcs) f.body.forEach(visit);
}

const isPresent = (e: Expr): e is Construct =>
  e.op === 'construct' &&
  e.args.length === 2 &&
  e.args[1]!.op === 'lit' &&
  e.args[1].value === true;

function readWithNoChoice(s: Stmt, fn: Fn): Stmt[] | undefined {
  if (s.s !== 'if' || !choosesOnReceiver(s) || stmtHasEffect(s, fn)) return undefined;
  const { cond, body } = s.arms[0]!;
  const [there, absent] = [body.at(-1), s.elseBody?.at(-1)];
  if (there?.s !== 'assign' || absent?.s !== 'assign') return undefined;
  const { type } = there.expr;
  const expr: Expr = isPresent(there.expr)
    ? { ...there.expr, args: [there.expr.args[0]!, cond] }
    : { op: 'select', type, cond, ifTrue: there.expr, ifFalse: absent.expr };
  const setup = body.slice(0, -1).map((moved) => besideInUnit(s, moved));
  return [...setup, inTheUnitOf(s, { ...there, expr })];
}

export function quietChoices(body: readonly Stmt[], fn: Fn): readonly Stmt[] {
  const inside = (b: readonly Stmt[]): readonly Stmt[] => quietChoices(b, fn);
  const out = body.flatMap((s): Stmt[] => {
    const within = s.s === 'for' ? withLoopBody(s, inside(s.body)) : withBodies(s, inside);
    return readWithNoChoice(within, fn) ?? [within];
  });
  return out.length === body.length && out.every((s, i) => s === body[i]) ? body : out;
}

const withLoopBody = (s: Extract<Stmt, { s: 'for' }>, body: readonly Stmt[]): Stmt =>
  body === s.body ? s : { ...s, body };
