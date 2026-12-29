import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { mapPlace } from '../hoist-in-place/operands.js';
import { countingLoop, withBodies, withStep } from '../hoist-in-place/step-in-body.js';
import { namesVisibleIn } from '../fresh-names.js';
import { mustRunOnce } from '../runs-once.js';

type AssignOp = Extract<Stmt, { s: 'assignOp' }>;

export const isF32ish = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar === 'f32') || (t.kind === 'vec' && t.elem === 'f32');

function spelledOut(s: AssignOp, target: Expr): Stmt {
  return {
    s: 'assign',
    target,
    expr: { op: 'binop', type: target.type, bop: s.bop, a: target, b: s.expr },
    ...(s.span !== undefined ? { span: s.span } : {}),
  };
}

function freshNames(m: ModuleDecl, f: FuncDecl): () => string {
  let taken: Set<string> | undefined;
  return () => {
    taken ??= namesVisibleIn(m, f);
    let n = 0;
    while (taken.has(`_at${String(n)}`)) n++;
    taken.add(`_at${String(n)}`);
    return `_at${String(n)}`;
  };
}

export function compoundsSpelledOut(m: ModuleDecl, f: FuncDecl): readonly Stmt[] {
  const fresh = freshNames(m, f);
  const list = (body: readonly Stmt[]): readonly Stmt[] => body.flatMap(statement);
  const statement = (s: Stmt): readonly Stmt[] => {
    if (s.s === 'for') return loop({ ...s, body: list(s.body) });
    if (s.s !== 'assignOp' || !isF32ish(s.target.type)) return [withBodies(s, list)];
    const isSteady = ![s.target, s.expr].some((e) => mustRunOnce(e, m.funcs));
    if (isSteady) return [spelledOut(s, s.target)];
    const held: Stmt[] = [];
    const target = mapPlace(s.target, (idx) => {
      if (idx.op === 'lit') return idx;
      const name = fresh();
      held.push({ s: 'let', name, expr: idx, ...(s.span !== undefined ? { span: s.span } : {}) });
      return { op: 'varref', type: idx.type, name };
    });
    return [...held, spelledOut(s, target)];
  };
  const loop = (s: Extract<Stmt, { s: 'for' }>): readonly Stmt[] => {
    const init = statement(s.init);
    const update = statement(s.update);
    if (update.length === 1)
      return [...init.slice(0, -1), { ...s, init: init.at(-1)!, update: update[0]! }];
    const step = (): readonly Stmt[] => update;
    const inBody = countingLoop(fresh(), s.cond, withStep(s.body, step, step));
    return [...init, s.span === undefined ? inBody : { ...inBody, span: s.span }];
  };
  return list(f.body);
}
