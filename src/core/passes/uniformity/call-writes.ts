import type { Expr } from '../../ir/nodes.js';
import { eachExpr } from '../../ir/visit.js';
import { NON_UNIFORM_BECAUSE, joinAll } from './classify.js';
import { joinKnown } from './lattice.js';
import { rootVarref } from './places.js';
import type { Cx, Env, Flow, Known } from './types.js';

type Call = Extract<Expr, { op: 'call' }>;

function writtenArguments(cx: Cx, env: Env, call: Call): Map<string, Known> {
  const out = new Map<string, Known>();
  for (const [at, write] of cx.retDeps.get(call.fn)?.writes ?? []) {
    const root = call.args[at] && rootVarref(call.args[at]);
    if (root === undefined) continue;
    const callee = `${cx.source.calleeText?.(call) ?? call.fn}(…)`;
    const value: Known =
      write.nonUniform === undefined
        ? joinAll(
            cx,
            env,
            call.args.filter((_a, i) => write.params.has(i)),
            callee,
          )
        : { at: 'non-uniform', why: `${callee}, ${NON_UNIFORM_BECAUSE[write.nonUniform]}` };
    out.set(root, value);
  }
  return out;
}

export function afterCalls(cx: Cx, e: Expr, flow: Flow): Flow {
  let env = flow.env;
  eachExpr(e, (x) => {
    if (x.op !== 'call') return;
    for (const [root, value] of writtenArguments(cx, env, x)) {
      const written = joinKnown(value, { at: flow.at, why: flow.why });
      env = new Map(env).set(root, joinKnown(env.get(root) ?? written, written));
    }
  });
  return env === flow.env ? flow : { ...flow, env };
}
