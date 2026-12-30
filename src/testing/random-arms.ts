import { isBuiltinCall } from '../core/builtin-ids.js';
import { operationOf, type OperationKind } from '../core/explain/operations.js';
import type { Expr, FuncDecl, Stmt } from '../core/ir/index.js';
import { mapChildren, mapStmtExpr } from '../core/ir/visit.js';

export type ForStmt = Extract<Stmt, { s: 'for' }>;
type Select = Extract<Expr, { op: 'select' }>;
type Leaves = 'next' | 'break' | 'continue' | 'return';

export interface RunProgram {
  readonly functions: readonly FuncDecl[];
  readonly entry: FuncDecl;
  readonly turnsOf: (loop: ForStmt) => number | undefined;
  readonly takesOneArm: (e: Select) => boolean;
  readonly continuesItsIf: (s: Stmt) => boolean;
  readonly branchOf?: (node: Stmt | Expr) => string | undefined;
  readonly keyOfLoop?: (loop: ForStmt) => string | undefined;
}

export interface Taken {
  readonly branch: string;
  readonly arm: number;
}

export interface OneRun extends Record<OperationKind, number> {
  readonly calls: ReadonlyMap<FuncDecl, number>;
  readonly turns: ReadonlyMap<string, number>;
  readonly inOneTurn: ReadonlyMap<string, Record<OperationKind, number>>;
  readonly reached: boolean;
}

export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const add = <K>(counts: Map<K, number>, key: K): void => {
  counts.set(key, (counts.get(key) ?? 0) + 1);
};

export function runOnce(program: RunProgram, random: () => number, always?: Taken): OneRun {
  const byName = new Map(program.functions.map((f) => [f.name, f]));
  const calls = new Map<FuncDecl, number>();
  const turnsMade = new Map<string, number>();
  const inOneTurn = new Map<string, Record<OperationKind, number>>();
  const made = { mathCalls: 0, arithmetic: 0 };
  const usual = new Map<object, number>();
  const visits = new Map<object, number>();
  const changesEvery = 1 + Math.floor(random() * 12);
  let reached = false;
  const pick = (node: Stmt | Expr, ways: number): number => {
    if (always !== undefined && program.branchOf?.(node) === always.branch) {
      reached = true;
      return always.arm;
    }
    if (!usual.has(node)) usual.set(node, random() < 0.7 ? Math.floor(random() * ways) : -1);
    const visit = (visits.get(node) ?? 0) + 1;
    visits.set(node, visit);
    const most = usual.get(node)!;
    return most < 0 || visit % changesEvery === 0 ? Math.floor(random() * ways) : most;
  };
  const operation = (node: Stmt | Expr): void => {
    const kind = operationOf(node);
    if (kind !== undefined) made[kind]++;
  };
  const expr = (e: Expr): void => {
    if (e.op === 'call' && e.fn.startsWith('console.')) return;
    if (e.op === 'select' && program.takesOneArm(e)) {
      expr(e.cond);
      expr(pick(e, 2) === 0 ? e.ifTrue : e.ifFalse);
      return;
    }
    if (e.op === 'matchExpr') {
      expr(e.scrutinee);
      const values = [...e.cases.map(([, v]) => v), e.default];
      expr(values[pick(e, values.length)]!);
      return;
    }
    mapChildren(e, (c) => {
      expr(c);
      return c;
    });
    operation(e);
    const callee =
      e.op === 'call' && !isBuiltinCall(e) && e.host !== true ? byName.get(e.fn) : undefined;
    if (callee !== undefined) call(callee);
  };
  const call = (f: FuncDecl): void => {
    add(calls, f);
    body(f.body);
  };
  const body = (all: readonly Stmt[]): Leaves => {
    for (const s of all) {
      const leaves = stmt(s);
      if (leaves !== 'next') return leaves;
    }
    return 'next';
  };
  const parts = (s: Stmt): void => {
    mapStmtExpr(
      s,
      (e) => {
        expr(e);
        return e;
      },
      (b) => b,
    );
    operation(s);
  };
  const branch = (s: Extract<Stmt, { s: 'if' }>): Leaves => {
    const arms: { readonly ahead: () => void; readonly body: readonly Stmt[] }[] = [];
    let ahead: readonly Stmt[] = [];
    let otherwise: readonly Stmt[] = [];
    for (let at: typeof s | undefined = s; at !== undefined;) {
      for (const arm of at.arms) {
        const before = ahead;
        arms.push({
          ahead: () => {
            body(before);
            expr(arm.cond);
          },
          body: arm.body,
        });
        ahead = [];
      }
      otherwise = at.elseBody ?? [];
      const next: Stmt | undefined = otherwise.at(-1);
      const goesOn = next?.s === 'if' && program.continuesItsIf(next);
      if (goesOn) ahead = otherwise.slice(0, -1);
      at = goesOn ? next : undefined;
    }
    const taken = pick(s, arms.length + 1);
    for (const arm of arms.slice(0, taken + 1)) arm.ahead();
    return body(arms[taken]?.body ?? otherwise);
  };
  const turnOf = (s: ForStmt): Leaves => {
    expr(s.cond);
    const leaves = body(s.body);
    if (leaves === 'next' || leaves === 'continue') stmt(s.update);
    return leaves;
  };
  const loop = (s: ForStmt): Leaves => {
    stmt(s.init);
    const key = program.keyOfLoop?.(s);
    const counted = program.turnsOf(s);
    for (let turn = 0; turn < (counted ?? Math.floor(random() * 2)); turn++) {
      const before = { ...made };
      if (key !== undefined) add(turnsMade, key);
      const leaves = turnOf(s);
      if (key !== undefined) {
        const most = inOneTurn.get(key);
        inOneTurn.set(key, {
          mathCalls: Math.max(most?.mathCalls ?? 0, made.mathCalls - before.mathCalls),
          arithmetic: Math.max(most?.arithmetic ?? 0, made.arithmetic - before.arithmetic),
        });
      }
      if (leaves === 'break') return 'next';
      if (leaves === 'return') return leaves;
      if (counted === undefined) return 'next';
    }
    if (counted !== undefined) expr(s.cond);
    return 'next';
  };
  const stmt = (s: Stmt): Leaves => {
    switch (s.s) {
      case 'if':
        return branch(s);
      case 'switch': {
        expr(s.scrut);
        const taken = pick(s, s.cases.length + 1);
        const leaves = body(s.cases[taken]?.body ?? s.defaultBody ?? []);
        return leaves === 'break' ? 'next' : leaves;
      }
      case 'for':
        return loop(s);
      case 'break':
      case 'continue':
        return s.s;
      default:
        parts(s);
        return s.s === 'return' ? 'return' : 'next';
    }
  };
  call(program.entry);
  return { ...made, calls, turns: turnsMade, inOneTurn, reached };
}
