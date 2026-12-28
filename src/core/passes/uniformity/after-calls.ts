import type { Expr } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { NON_UNIFORM_BECAUSE, joinAll } from './classify.js';
import { UNKNOWN_CHOICE } from './choice.js';
import { joinKnown } from './lattice.js';
import { targetRoot } from '../opt/expr-utils/roots.js';
import type { Cx, Env, Flow, Known } from './types.js';

type Call = Extract<Expr, { op: 'call' }>;

function nonUniformObjects(cx: Cx, flow: Flow, call: Call): Map<string, Known> {
  const out = new Map<string, Known>();
  for (const [at, taint] of cx.retDeps(call, cx.f)?.objects ?? []) {
    const root = call.args[at] && targetRoot(call.args[at]);
    if (root === undefined) continue;
    const callee = `${cx.source.calleeText?.(call) ?? call.fn}(…)`;
    const sources = call.args.filter((_a, i) => taint.params.has(i));
    const value: Known =
      taint.nonUniform === undefined
        ? joinKnown(joinAll(cx, flow.env, sources, callee), { at: flow.at, why: flow.why })
        : { at: 'non-uniform', why: `${callee}, ${NON_UNIFORM_BECAUSE[taint.nonUniform]}` };
    if (value.at === 'non-uniform') out.set(root, value);
  }
  return out;
}

// Why: a call result that this analysis cannot prove uniform is uniform to Tint (measured), so an
// object that a call takes changes only when the reason is definite.
export function afterCalls(cx: Cx, e: Expr, flow: Flow): Flow {
  let env: Env = flow.env;
  eachExpr(e, (x) => {
    if (x.op !== 'call') return;
    for (const [root, taint] of nonUniformObjects(cx, { ...flow, env }, x)) {
      const prior = env.get(root);
      const value = prior?.choice === undefined ? taint : { ...taint, choice: UNKNOWN_CHOICE };
      env = new Map(env).set(root, prior === undefined ? value : joinKnown(prior, value));
    }
  });
  return env === flow.env ? flow : { ...flow, env };
}
