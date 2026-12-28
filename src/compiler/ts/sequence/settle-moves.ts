import type { Expr, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { effectNames } from '../../../core/passes/hoist-in-place/operands.js';
import { conditionalRules, type ConditionalRules } from '../../../core/passes/select-composite.js';
import { stripOrigins } from '../function-values/identity/origin.js';
import { isBeforeChoice, stripMoved } from './moved.js';
import { nameChainBranches } from './receiver-choice.js';
import { withBodies } from '../../../core/passes/hoist-in-place/step-in-body.js';
import type { Fn } from './writes.js';

type If = Extract<Stmt, { s: 'if' }>;

interface Arm {
  readonly ahead: readonly Stmt[];
  readonly value: Expr;
  readonly name: string;
}

function armOf(body: readonly Stmt[] | undefined): Arm | undefined {
  const last = body?.at(-1);
  if (last?.s !== 'assign' || last.target.op !== 'varref') return undefined;
  const ahead = body!.slice(0, -1);
  return ahead.every((s) => s.s === 'let')
    ? { ahead, value: last.expr, name: last.target.name }
    : undefined;
}

const valueOf = (s: Stmt): Expr[] => (s.s === 'let' ? [s.expr] : []);

const changesState = (e: Expr, { effects }: ConditionalRules): boolean =>
  effectNames(e, effects).size > 0;

function asOperator(s: If, rules: ConditionalRules): Stmt[] | undefined {
  const [yes, no] = [armOf(s.arms[0]!.body), armOf(s.elseBody)];
  if (yes === undefined || no === undefined) return undefined;
  const { cond } = s.arms[0]!;
  const ahead = [...yes.ahead, ...no.ahead];
  const both = [...ahead.flatMap(valueOf), yes.value, no.value];
  if ([cond, ...both].some((e) => changesState(e, rules))) return undefined;
  const { type } = yes.value;
  const expr: Expr = { op: 'select', type, cond, ifTrue: yes.value, ifFalse: no.value };
  return [...ahead, { s: 'let', name: yes.name, expr }];
}

function withOperators(body: readonly Stmt[], rules: ConditionalRules, built: Fn['built']): Stmt[] {
  const picked = new Set<string>();
  const keepName = (from: Stmt, to: Stmt): Stmt => {
    const name = built.get(from);
    if (to !== from && name !== undefined) built.set(to, name);
    return to;
  };
  const out = body.flatMap((s): Stmt[] => {
    const inside = (b: readonly Stmt[]): Stmt[] => withOperators(b, rules, built);
    const within = keepName(
      s,
      s.s === 'for' ? { ...s, body: inside(s.body) } : withBodies(s, inside),
    );
    if (within.s !== 'if' || !isBeforeChoice(within)) return [within];
    const chosen = asOperator(within, rules);
    if (chosen === undefined) built.set(within, 'conditional');
    else for (const t of chosen.slice(-1)) if (t.s === 'let') picked.add(t.name);
    return chosen ?? [within];
  });
  return out.filter((s) => s.s !== 'var' || !isBeforeChoice(s) || !picked.has(s.name));
}

const holdsAChoice = (body: readonly Stmt[]): boolean => {
  let found = false;
  const visit = (s: Stmt): void => {
    if (s.s === 'if' && isBeforeChoice(s)) found = true;
    eachStmtExpr(s, () => {}, visit);
  };
  body.forEach(visit);
  return found;
};

export function settleMoves(m: ModuleDecl, built: Fn['built']): void {
  const chosen = m.funcs.filter((f) => holdsAChoice(f.body));
  if (chosen.length > 0) {
    const rules = conditionalRules(m);
    for (const f of chosen)
      (f as { body: readonly Stmt[] }).body = withOperators(f.body, rules, built);
  }
  nameChainBranches(m.funcs, built);
  stripMoved(m.funcs);
  stripOrigins(m.funcs);
}
