// Implements: Rule 7.9, Rule 8.5 (docs/language-design.md; traced in reqs/).
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { boolT } from '../../../core/ir/types.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { withBodies } from '../../../core/passes/hoist-in-place/step-in-body.js';
import { zeroOfInner } from '../optional/values.js';
import {
  beforeItsChoice,
  besideInUnit,
  choosesOnReceiver,
  inTheUnitOf,
  isBeforeChoice,
  isShortCircuit,
  movedInto,
  movedTempOf,
  unitOf,
} from './moved.js';
import { fresh } from './names.js';
import { putBack, valuesOf, type MoveFacts } from './put-back.js';
import type { Holds } from './reached.js';
import { SeenOrder } from './seen-order.js';
import { sameBranchAs } from './written-branch.js';
import { hasWrite } from './writes.js';

type If = Extract<Stmt, { s: 'if' }>;

interface Arm {
  readonly ahead: readonly Stmt[];
  readonly value: Expr;
}

interface Choice {
  readonly name: string;
  readonly branch: If;
  readonly cond: Expr;
  readonly yes: Arm;
  readonly no: Arm;
}

function armOf(body: readonly Stmt[] | undefined, name: string): Arm | undefined {
  const last = body?.at(-1);
  if (last?.s !== 'assign' || last.target.op !== 'varref' || last.target.name !== name)
    return undefined;
  return { ahead: body!.slice(0, -1), value: last.expr };
}

function choiceAt(first: Stmt, next: Stmt | undefined): Choice | undefined {
  const name = movedTempOf(first);
  if (name === undefined || first.s !== 'var' || first.init !== undefined) return undefined;
  if (next?.s !== 'if' || movedTempOf(next) !== name || next.arms.length !== 1) return undefined;
  const { cond, body } = next.arms[0]!;
  const [yes, no] = [armOf(body, name), armOf(next.elseBody, name)];
  return yes && no && { name, branch: next, cond, yes, no };
}

const isLit = (e: Expr, value: boolean): boolean => e.op === 'lit' && e.value === value;

function asOperator({ branch, yes, no }: Choice, cond: Expr): Expr {
  if (isShortCircuit(branch)) {
    const lop = isLit(no.value, false) ? '&&' : '||';
    return { op: 'logical', type: boolT, lop, a: cond, b: lop === '&&' ? yes.value : no.value };
  }
  const { type } = yes.value;
  return sameBranchAs(branch, {
    op: 'select',
    type,
    cond,
    ifTrue: yes.value,
    ifFalse: no.value,
  });
}

const allValues = (s: Stmt): Expr[] =>
  s.s === 'if'
    ? [
        ...s.arms.flatMap((a) => [a.cond, ...a.body.flatMap(allValues)]),
        ...(s.elseBody ?? []).flatMap(allValues),
      ]
    : valuesOf(s);

function runsCode(e: Expr): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op === 'call') found = true;
  });
  return found;
}

function withoutSpan(s: Stmt): Stmt {
  if (!('span' in s)) return s;
  const { span: _, ...rest } = s;
  return rest as Stmt;
}

function guarded(
  s: Stmt,
  { branch }: Choice,
  cond: Expr,
  isYes: boolean,
  { structs }: MoveFacts,
): Stmt {
  if (s.s === 'var' && s.init === undefined) return s;
  if (s.s !== 'let')
    return inTheUnitOf(
      s,
      sameBranchAs<Stmt>(branch, {
        s: 'if',
        arms: [{ cond, body: isYes ? [s] : [] }],
        ...(isYes ? {} : { elseBody: [s] }),
      }),
    );
  const { type } = s.expr;
  const zero = zeroOfInner(type, structs);
  const [ifTrue, ifFalse] = isYes ? [s.expr, zero] : [zero, s.expr];
  return { ...s, expr: sameBranchAs(branch, { op: 'select', type, cond, ifTrue, ifFalse }) };
}

function aheadOf(choice: Choice, cond: Expr, isYes: boolean, facts: MoveFacts): Stmt[] {
  const arm = isYes ? choice.yes : choice.no;
  return arm.ahead.map((s, i) => {
    const after = [...arm.ahead.slice(i + 1).flatMap(allValues), arm.value];
    const moved = withoutSpan(s);
    const runsForAll = after.some(facts.isCollective) || allValues(s).some(facts.meetsWorkgroup);
    return runsForAll ? moved : guarded(moved, choice, cond, isYes, facts);
  });
}

function movedAhead(
  choice: Choice,
  facts: MoveFacts,
): { readonly ahead: Stmt[]; readonly value: Expr } | undefined {
  const { branch, yes, no } = choice;
  const { fn, isCollective, runsHostCode } = facts;
  const ahead = [...yes.ahead, ...no.ahead];
  if (ahead.length === 0) return { ahead: [], value: asOperator(choice, choice.cond) };
  if (isShortCircuit(branch) || choosesOnReceiver(branch) || !ahead.every(isBeforeChoice))
    return undefined;
  const values = ahead.flatMap(allValues);
  const staysInArm = (e: Expr): boolean => hasWrite(e, fn) || runsHostCode(e);
  if ([...values, yes.value, no.value].some(staysInArm)) return undefined;
  if (!values.some(isCollective)) return undefined;
  const bound: Stmt[] = [];
  let { cond } = choice;
  if (runsCode(cond)) {
    const name = fresh(fn);
    bound.push(beforeItsChoice(movedInto(name, { s: 'let', name, expr: cond })));
    cond = { op: 'varref', type: cond.type, name };
  }
  const moved = [...aheadOf(choice, cond, true, facts), ...aheadOf(choice, cond, false, facts)];
  return {
    ahead: [...bound, ...moved].map((s) => besideInUnit(branch, s)),
    value: asOperator(choice, cond),
  };
}

const keptBranch = ({ branch, yes, no }: Choice, declared: Stmt): Stmt[] =>
  [...yes.ahead, ...no.ahead].every(isBeforeChoice)
    ? [withoutSpan(declared), withoutSpan(branch)]
    : [declared, branch];

function undoneUnit(unit: readonly Stmt[], facts: MoveFacts, isArm: boolean): Stmt[] {
  const order = new SeenOrder(facts.fn);
  let undone = undoneInOrder(unit, facts, isArm, order);
  while (order.isBroken()) undone = undoneInOrder(unit, facts, isArm, order);
  return undone;
}

function undoneInOrder(
  unit: readonly Stmt[],
  facts: MoveFacts,
  isArm: boolean,
  order: SeenOrder,
): Stmt[] {
  const { fn, isCollective, mayNotEnd } = facts;
  const out: Stmt[] = [];
  let rest = [...unit];
  const isShared = unit.flatMap(allValues).some(isCollective);
  const staysAhead = (e: Expr): boolean => (isArm ? !isShared && mayNotEnd(e) : isShared);
  while (rest.length > 0) {
    const [first, ...later] = rest as [Stmt, ...Stmt[]];
    const back = (name: string, value: Expr, others: readonly Stmt[]): Stmt[] | undefined =>
      hasWrite(value, fn) || order.keeps(name)
        ? undefined
        : putBack(name, value, [...out, ...others], others, facts);
    const choice = choiceAt(first, later[0]);
    if (choice !== undefined) {
      const moved = movedAhead(choice, facts);
      const others = later.slice(1);
      if (moved === undefined) {
        order.staysAhead(allValues(choice.branch));
        out.push(...keptBranch(choice, first));
        rest = others;
        continue;
      }
      out.push(...moved.ahead);
      const { name } = choice;
      const done = back(name, moved.value, others);
      order.staysAhead(moved.ahead.flatMap(allValues));
      if (done === undefined) {
        order.staysAhead([moved.value]);
        out.push(
          beforeItsChoice(inTheUnitOf(choice.branch, { s: 'let', name, expr: moved.value })),
        );
      } else order.goesBack(name, moved.value);
      rest = done ?? others;
      continue;
    }
    const mayGoBack = first.s === 'let' && isBeforeChoice(first) && !staysAhead(first.expr);
    const done =
      mayGoBack && !isCollective(first.expr) ? back(first.name, first.expr, later) : undefined;
    if (done === undefined) {
      if (movedTempOf(first) !== undefined) order.staysAhead(allValues(first));
      out.push(asWritten(first, isCollective));
    } else if (first.s === 'let') order.goesBack(first.name, first.expr);
    rest = done ?? later;
  }
  return out;
}

const asWritten = (s: Stmt, isCollective: Holds): Stmt =>
  s.s === 'let' && isBeforeChoice(s) && s.expr.op !== 'call' && !isCollective(s.expr)
    ? withoutSpan(s)
    : s;

function holdsAMove(body: readonly Stmt[]): boolean {
  return body.some(
    (s) =>
      isBeforeChoice(s) ||
      (s.s === 'for' && holdsAMove(s.body)) ||
      (s.s === 'if' && (s.arms.some((a) => holdsAMove(a.body)) || holdsAMove(s.elseBody ?? []))) ||
      (s.s === 'switch' &&
        (s.cases.some((c) => holdsAMove(c.body)) || holdsAMove(s.defaultBody ?? []))),
  );
}

export function undoMoves(
  body: readonly Stmt[],
  facts: () => MoveFacts,
  isArm = false,
): readonly Stmt[] {
  if (!holdsAMove(body)) return body;
  const inside = body.map((s) => {
    const within = (b: readonly Stmt[]): readonly Stmt[] =>
      undoMoves(b, facts, movedTempOf(s) !== undefined);
    return s.s === 'for' ? { ...s, body: within(s.body) } : withBodies(s, within);
  });
  const out: Stmt[] = [];
  for (let i = 0; i < inside.length;) {
    let end = i + 1;
    const unit = unitOf(inside[i]!);
    while (unit !== undefined && end < inside.length && unitOf(inside[end]!) === unit) end++;
    out.push(...undoneUnit(inside.slice(i, end), facts(), isArm));
    i = end;
  }
  return out;
}
