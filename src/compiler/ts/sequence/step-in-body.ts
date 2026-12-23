import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { i32T } from '../../../core/ir/types.js';

type For = Extract<Stmt, { s: 'for' }>;
type Step = () => readonly Stmt[];

export function countingLoop(name: string, cond: Expr, body: readonly Stmt[]): For {
  const w = { op: 'varref' as const, type: i32T, name };
  return {
    s: 'for',
    init: { s: 'var', name, type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
    cond,
    update: {
      s: 'assign',
      target: w,
      expr: { op: 'binop', type: i32T, bop: '+', a: w, b: { op: 'lit', type: i32T, value: 1 } },
    },
    body,
  };
}

const LEAVES: ReadonlySet<Stmt['s']> = new Set(['continue', 'break', 'return', 'discard']);

export function withStep(body: readonly Stmt[], atContinue: Step, atEnd: Step): Stmt[] {
  const out = [...stepBeforeContinue(body, atContinue)];
  const last = out[out.length - 1];
  if (last === undefined || !LEAVES.has(last.s)) out.push(...atEnd());
  return out;
}

function stepBeforeContinue(body: readonly Stmt[], step: Step): readonly Stmt[] {
  const inside = (b: readonly Stmt[]): readonly Stmt[] => stepBeforeContinue(b, step);
  const out = body.flatMap((s): Stmt[] => {
    if (s.s === 'continue') return [...step(), s];
    return [withBodies(s, inside)];
  });
  return out.length === body.length && out.every((s, i) => s === body[i]) ? body : out;
}

export function withBodies(s: Stmt, inside: (b: readonly Stmt[]) => readonly Stmt[]): Stmt {
  if (s.s === 'if') {
    const arms = s.arms.map((a) => ({ ...a, body: inside(a.body) }));
    const elseBody = s.elseBody && inside(s.elseBody);
    if (elseBody === s.elseBody && arms.every((a, i) => a.body === s.arms[i]!.body)) return s;
    return elseBody === undefined ? { ...s, arms } : { ...s, arms, elseBody };
  }
  if (s.s === 'switch') {
    const cases = s.cases.map((c) => ({ ...c, body: inside(c.body) }));
    const defaultBody = s.defaultBody && inside(s.defaultBody);
    if (defaultBody === s.defaultBody && cases.every((c, i) => c.body === s.cases[i]!.body))
      return s;
    return defaultBody === undefined ? { ...s, cases } : { ...s, cases, defaultBody };
  }
  return s;
}
