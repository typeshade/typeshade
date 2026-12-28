import type { Expr, Stmt } from '../ir/nodes.js';
import { boolT, i32T } from '../ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../ir/visit.js';
import { DISCARD_EFFECT, SYNC_WRITE, exprHasEffect } from './effects.js';
import { bodyHasRaw } from './opt/expr-utils/statements.js';
import { collectMutatedRoots, refsLocal } from './opt/expr-utils/roots.js';
import { mapPlace, mustPrecede, operandsOf, effectNames } from './hoist-in-place/operands.js';
import { countingLoop, withStep } from './hoist-in-place/step-in-body.js';
import type { Effects, Rewrite } from './hoist-in-place/operands.js';

type ForStmt = Extract<Stmt, { s: 'for' }>;
type IfStmt = Extract<Stmt, { s: 'if' }>;
type AssignOp = Extract<Stmt, { s: 'assignOp' }>;
type Select = Extract<Expr, { op: 'select' }>;
type Branch = Extract<Expr, { op: 'select' | 'matchExpr' | 'logical' }>;

export interface HoistRules {
  readonly effects: Effects;
  readonly needsStatement: (e: Expr) => boolean;
  readonly cannotStayInUpdate: (e: Expr) => boolean;
  readonly settlesOperands: (e: Expr) => boolean;
  readonly mustStayConditional: (e: Expr) => boolean;
  readonly isCollective: (e: Expr) => boolean;
  readonly freshName: () => string;
  readonly directTarget?: (s: Stmt) => { target: Expr; value: Expr } | undefined;
}

export const MAX_NESTED = 24;

const literal = (value: boolean): Expr => ({ op: 'lit', type: boolT, value });

const isFalse = (e: Expr): Expr => ({
  op: 'compare',
  type: boolT,
  cop: '==',
  a: e,
  b: literal(false),
});

function joinElseIf(s: IfStmt): IfStmt {
  const only = s.elseBody?.length === 1 ? s.elseBody[0] : undefined;
  if (only?.s !== 'if') return s;
  return { ...s, arms: [...s.arms, ...only.arms], elseBody: only.elseBody };
}

function asSwitchable(scrutinee: Expr): Expr {
  const { type } = scrutinee;
  const isInteger = type.kind === 'scalar' && (type.scalar === 'i32' || type.scalar === 'u32');
  return isInteger ? scrutinee : { op: 'call', type: i32T, fn: 'i32', args: [scrutinee] };
}

function statementHolds(s: Stmt, wanted: (e: Expr) => boolean): boolean {
  let found = false;
  eachStmtExpr(s, (e) =>
    eachExpr(e, (x) => {
      found ||= wanted(x);
    }),
  );
  return found;
}

class InPlaceHoister {
  private readonly nesting = new WeakMap<Expr, number>();

  constructor(private readonly rules: HoistRules) {}

  private depth(e: Expr): number {
    let known = this.nesting.get(e);
    if (known === undefined) {
      let below = 0;
      mapChildren(e, (child) => {
        below = Math.max(below, this.depth(child));
        return child;
      });
      known = below + (this.rules.needsStatement(e) ? 1 : 0);
      this.nesting.set(e, known);
    }
    return known;
  }

  private holds(e: Expr): boolean {
    return this.depth(e) > 0;
  }

  list(stmts: readonly Stmt[]): Stmt[] {
    const out: Stmt[] = [];
    for (const s of stmts) this.stmt(s, out);
    return out;
  }

  private stmt(s: Stmt, out: Stmt[]): void {
    switch (s.s) {
      case 'if':
        this.chain(s, out);
        break;
      case 'for':
        this.loop(s, out);
        break;
      case 'switch':
        out.push({
          ...s,
          scrut: this.value(s.scrut, out),
          cases: s.cases.map((c) => ({ ...c, body: this.list(c.body) })),
          defaultBody: s.defaultBody && this.list(s.defaultBody),
        });
        break;
      default:
        if (!this.intoDirectTarget(s, out)) out.push(this.simple(s, out));
    }
  }

  private simple(s: Stmt, out: Stmt[]): Stmt {
    switch (s.s) {
      case 'let':
      case 'call':
        return { ...s, expr: this.value(s.expr, out) };
      case 'return':
        return s.expr === undefined ? s : { ...s, expr: this.value(s.expr, out) };
      case 'var':
        return s.init === undefined ? s : { ...s, init: this.value(s.init, out) };
      case 'assign':
        return this.assign(s, out);
      case 'assignOp':
        return this.assignOp(s, out);
      default:
        return s;
    }
  }

  private value(e: Expr, out: Stmt[]): Expr {
    if (!this.holds(e)) return e;
    if (e.op === 'select' && this.rules.settlesOperands(e)) return this.operandsAhead(e, out);
    if (this.isBranch(e)) return this.intoSlot(e, out);
    return this.inOrder(operandsOf(e, this.rules.effects), out);
  }

  private operandsAhead(e: Select, out: Stmt[]): Expr {
    const ahead = (operand: Expr): Expr => this.bind(this.value(operand, out), out);
    const cond = ahead(e.cond);
    if (e.cond.type.kind === 'scalar') return this.value({ ...e, cond }, out);
    return { ...e, cond, ifTrue: ahead(e.ifTrue), ifFalse: ahead(e.ifFalse) };
  }

  private isBranch(e: Expr): e is Branch {
    if (e.op === 'logical') return this.holds(e.b) && this.rules.mustStayConditional(e.b);
    const { needsStatement, settlesOperands } = this.rules;
    return (e.op === 'select' || e.op === 'matchExpr') && needsStatement(e) && !settlesOperands(e);
  }

  private inOrder<T>(mapOperands: (onOperand: Rewrite) => T, out: Stmt[]): T {
    const operands: Expr[] = [];
    mapOperands((e) => {
      operands.push(e);
      return e;
    });
    operands.forEach((operand, at) => {
      if (!this.holds(operand)) return;
      this.bindBefore(operand, at, operands, out);
      operands[at] = this.value(operand, out);
    });
    let next = 0;
    return mapOperands(() => operands[next++]!);
  }

  private bindBefore(hoisted: Expr, at: number, operands: Expr[], out: Stmt[]): void {
    const moved = [hoisted];
    const early: number[] = [];
    for (let i = at - 1; i >= 0; i--) {
      if (!mustPrecede(operands[i]!, moved, this.rules.effects)) continue;
      moved.push(operands[i]!);
      early.unshift(i);
    }
    for (const i of early) operands[i] = this.bind(operands[i]!, out);
  }

  private bind(e: Expr, out: Stmt[]): Expr {
    const name = this.rules.freshName();
    out.push({ s: 'let', name, expr: e });
    return { op: 'varref', type: e.type, name };
  }

  private intoSlot(e: Branch, out: Stmt[]): Expr {
    const name = this.rules.freshName();
    const slot: Expr = { op: 'varref', type: e.type, name };
    this.branch(e, slot, out, { s: 'var', name, type: e.type });
    return slot;
  }

  private branch(e: Branch, target: Expr, out: Stmt[], declaration?: Stmt): void {
    const declare = (): void => {
      if (declaration !== undefined) out.push(declaration);
    };
    if (e.op === 'matchExpr') {
      const values = [...e.cases.map(([, value]) => value), e.default];
      const [scrut, arms] = this.testAndArms(e.scrutinee, values, out);
      declare();
      out.push({
        s: 'switch',
        scrut: asSwitchable(scrut),
        cases: e.cases.map(([v], at) => ({ values: [v], body: this.assigned(target, arms[at]!) })),
        defaultBody: this.assigned(target, arms.at(-1)!),
      });
      return;
    }
    const [cond, ...values] =
      e.op === 'select'
        ? [e.cond, e.ifTrue, e.ifFalse]
        : e.lop === '&&'
          ? [e.a, e.b, literal(false)]
          : [e.a, literal(true), e.b];
    const [test, arms] = this.testAndArms(cond!, values, out);
    declare();
    out.push(
      joinElseIf({
        s: 'if',
        arms: [{ cond: test, body: this.assigned(target, arms[0]!) }],
        elseBody: this.assigned(target, arms[1]!),
      }),
    );
  }

  private testAndArms(cond: Expr, arms: readonly Expr[], out: Stmt[]): [Expr, Expr[]] {
    const { effects } = this.rules;
    const test = this.value(cond, out);
    const early = arms.map((arm) => this.runsAhead(arm));
    if (!early.includes(true)) return [test, [...arms]];
    const settled = exprHasEffect(test, effects.writes) ? this.bind(test, out) : test;
    return [settled, arms.map((arm, at) => (early[at] ? this.value(arm, out) : arm))];
  }

  private runsAhead(arm: Expr): boolean {
    const { effects, isCollective } = this.rules;
    if (!this.holds(arm)) return false;
    const names = effectNames(arm, effects);
    if ([...names].some((name) => name !== SYNC_WRITE && name !== DISCARD_EFFECT)) return false;
    if (isCollective(arm)) return true;
    if (names.has(DISCARD_EFFECT)) return false;
    return this.depth(arm) >= MAX_NESTED || exprHasEffect(arm, effects.writes);
  }

  private assigned(target: Expr, e: Expr): Stmt[] {
    const out: Stmt[] = [];
    if (this.holds(e) && this.isBranch(e)) this.branch(e, target, out);
    else out.push({ s: 'assign', target, expr: this.value(e, out) });
    return out;
  }

  private intoDirectTarget(s: Stmt, out: Stmt[]): boolean {
    const direct = this.rules.directTarget?.(s);
    if (direct === undefined || !this.holds(direct.value) || !this.isBranch(direct.value))
      return false;
    const declaration: Stmt | undefined =
      s.s === 'var' || s.s === 'let'
        ? { s: 'var', name: s.name, type: direct.value.type, span: s.span }
        : undefined;
    this.branch(direct.value, direct.target, out, declaration);
    return true;
  }

  private assign(s: Extract<Stmt, { s: 'assign' }>, out: Stmt[]): Stmt {
    return this.inOrder(
      (onOperand) => ({
        ...s,
        target: mapPlace(s.target, onOperand),
        expr: onOperand(s.expr),
      }),
      out,
    );
  }

  private assignOp(s: AssignOp, out: Stmt[]): Stmt {
    const { effects } = this.rules;
    if (!this.holds(s.expr) || !mustPrecede(s.target, [s.expr], effects))
      return this.inOrder(
        (onOperand) => ({
          ...s,
          target: mapPlace(s.target, onOperand),
          expr: onOperand(s.expr),
        }),
        out,
      );
    const target = mapPlace(s.target, (idx) => this.bind(this.value(idx, out), out));
    const old = this.bind(target, out);
    const expr = this.value(s.expr, out);
    const updated: Expr = { op: 'binop', type: target.type, bop: s.bop, a: old, b: expr };
    return { s: 'assign', target, expr: updated, span: s.span };
  }

  private chain(s: IfStmt, out: Stmt[]): void {
    const holding = s.arms.filter((arm) => this.holds(arm.cond)).length;
    const isTooDeep =
      holding > MAX_NESTED &&
      !s.arms.some((arm) => exprHasEffect(arm.cond, this.rules.effects.writes));
    const nested = isTooDeep ? -1 : s.arms.findIndex((arm, at) => at > 0 && this.holds(arm.cond));
    const arms = nested < 0 ? s.arms : s.arms.slice(0, nested);
    const lowered = arms.map((arm) => ({
      ...arm,
      cond: this.value(arm.cond, out),
      body: this.list(arm.body),
    }));
    const rest = nested < 0 ? s.elseBody : [{ ...s, arms: s.arms.slice(nested) }];
    out.push({ ...s, arms: lowered, elseBody: rest && this.list(rest) });
  }

  private withPlainHeader(s: ForStmt, out: Stmt[]): ForStmt {
    const init = this.simple(s.init, out);
    const staysInHeader = !statementHolds(s.update, this.rules.cannotStayInUpdate);
    if (staysInHeader || bodyHasRaw(s.body)) return { ...s, init };
    out.push(init);
    const step = (): Stmt[] => this.list([s.update]);
    const loop = countingLoop(this.rules.freshName(), s.cond, withStep(s.body, step, step));
    return s.span === undefined ? loop : { ...loop, span: s.span };
  }

  private loop(written: ForStmt, out: Stmt[]): void {
    const s = this.withPlainHeader(written, out);
    const body = this.list(s.body);
    const cond = this.holds(s.cond) ? this.steadyPartsBefore(s, out) : s.cond;
    if (!this.holds(cond)) {
      out.push({ ...s, cond, body });
      return;
    }
    const keepsTest = cond.op === 'logical' && cond.lop === '&&' && !this.holds(cond.a);
    const [header, tested] = keepsTest ? [cond.a, cond.b] : [literal(true), cond];
    const test: Stmt[] = [];
    const goesOn = this.value(tested, test);
    test.push({ s: 'if', arms: [{ cond: isFalse(goesOn), body: [{ s: 'break' }] }] });
    const { counted: _uncounted, ...loop } = s;
    out.push({ ...loop, cond: header, body: [...test, ...body] });
  }

  private steadyPartsBefore(s: ForStmt, out: Stmt[]): Expr {
    if (bodyHasRaw(s.body)) return s.cond;
    const { writes, reads } = this.rules.effects;
    const changing = new Set<string>();
    collectMutatedRoots([s], changing, writes);
    if (s.init.s === 'var' || s.init.s === 'let') changing.add(s.init.name);
    const visit = (e: Expr): Expr => {
      if (!this.holds(e)) return e;
      if (!this.rules.needsStatement(e)) return mapChildren(e, visit);
      const steady = !exprHasEffect(e, writes) && !refsLocal(e, changing, reads);
      return steady ? this.value(e, out) : e;
    };
    return visit(s.cond);
  }
}

export const hoistInPlace = (body: readonly Stmt[], rules: HoistRules): Stmt[] =>
  new InPlaceHoister(rules).list(body);
