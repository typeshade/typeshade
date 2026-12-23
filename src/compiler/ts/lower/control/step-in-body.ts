import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { i32T } from '../../../../core/ir/types.js';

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
  const out = stepBeforeContinue(body, atContinue);
  const last = out[out.length - 1];
  if (last === undefined || !LEAVES.has(last.s)) out.push(...atEnd());
  return out;
}

function stepBeforeContinue(body: readonly Stmt[], step: Step): Stmt[] {
  const inside = (b: readonly Stmt[]): Stmt[] => stepBeforeContinue(b, step);
  return body.flatMap((s): Stmt[] => {
    switch (s.s) {
      case 'continue':
        return [...step(), s];
      case 'if':
        return [
          {
            ...s,
            arms: s.arms.map((a) => ({ ...a, body: inside(a.body) })),
            ...(s.elseBody !== undefined ? { elseBody: inside(s.elseBody) } : {}),
          },
        ];
      case 'switch':
        return [
          {
            ...s,
            cases: s.cases.map((c) => ({ ...c, body: inside(c.body) })),
            ...(s.defaultBody !== undefined ? { defaultBody: inside(s.defaultBody) } : {}),
          },
        ];
      default:
        return [s];
    }
  });
}
