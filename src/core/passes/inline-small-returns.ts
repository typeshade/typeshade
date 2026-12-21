import type { Expr, Stmt } from '../ir/index.js';

type ReturnTo = (value: Expr | undefined) => Stmt[];

interface Tail {
  readonly body: Stmt[];
  readonly ends: boolean;
  readonly joins: number;
}

function holdsReturn(s: Stmt): boolean {
  switch (s.s) {
    case 'return':
      return true;
    case 'if':
      return (
        s.arms.some((a) => a.body.some(holdsReturn)) || (s.elseBody?.some(holdsReturn) ?? false)
      );
    case 'switch':
      return (
        s.cases.some((c) => c.body.some(holdsReturn)) || (s.defaultBody?.some(holdsReturn) ?? false)
      );
    case 'for':
      return s.body.some(holdsReturn);
    default:
      return false;
  }
}

function tailIf(s: Stmt & { s: 'if' }, after: Tail, returnTo: ReturnTo): Tail | undefined {
  const arms = s.arms.map((a) => tailify(a.body, returnTo, after));
  const other = tailify(s.elseBody ?? [], returnTo, after);
  if (other === undefined || arms.some((a) => a === undefined)) return undefined;
  const branches = [...(arms as Tail[]), other];
  return {
    body: [
      {
        ...s,
        arms: s.arms.map((a, k) => ({ cond: a.cond, body: branches[k]!.body })),
        ...(s.elseBody !== undefined || other.body.length > 0 ? { elseBody: other.body } : {}),
      },
    ],
    ends: branches.every((b) => b.ends),
    joins: branches.reduce((n, b) => n + b.joins, 0),
  };
}

export function tailify(body: readonly Stmt[], returnTo: ReturnTo, after?: Tail): Tail | undefined {
  const out: Stmt[] = [];
  for (let i = 0; i < body.length; i++) {
    const s = body[i]!;
    if (s.s === 'return') return { body: [...out, ...returnTo(s.expr)], ends: true, joins: 0 };
    if (!holdsReturn(s)) {
      out.push(s);
      continue;
    }
    if (s.s !== 'if') return undefined;
    const rest = tailify(body.slice(i + 1), returnTo, after);
    if (rest === undefined) return undefined;
    const t = tailIf(s, rest, returnTo);
    if (t === undefined || (t.joins > 1 && rest.body.length > 0)) return undefined;
    return { body: [...out, ...t.body], ends: t.ends, joins: rest.joins * t.joins };
  }
  if (after === undefined) return { body: out, ends: false, joins: 0 };
  return { body: [...out, ...after.body], ends: after.ends, joins: 1 };
}
