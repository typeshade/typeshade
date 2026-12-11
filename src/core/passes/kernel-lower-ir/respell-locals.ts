// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Expr, Stmt } from '../../ir/nodes.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { collectLocals } from '../opt/expr-utils.js';
import { mapExpr } from '../opt/ir-transform.js';
import { KERNEL_ENTRY_NAMES } from './names.js';

export function respellKernelLocals(
  body: readonly Stmt[],
  taken: Iterable<string>,
  sourceNames: Map<string, string>,
): readonly Stmt[] {
  const declared = new Set<string>();
  collectLocals(body, declared);
  const clashing = [...declared].filter((name) => KERNEL_ENTRY_NAMES.has(name));
  if (clashing.length === 0) return body;
  const used = new Set([...taken, ...declared, ...KERNEL_ENTRY_NAMES]);
  const spelled = new Map<string, string>();
  for (const name of clashing) {
    let n = 1;
    while (used.has(`${name}_${String(n)}`)) n++;
    const fresh = `${name}_${String(n)}`;
    used.add(fresh);
    spelled.set(name, fresh);
    sourceNames.set(fresh, name);
  }
  const rename = (e: Expr): Expr =>
    mapExpr(e, (x) =>
      x.op === 'varref' && spelled.has(x.name) ? { ...x, name: spelled.get(x.name)! } : x,
    );
  const go = (s: Stmt): Stmt => {
    const named =
      (s.s === 'let' || s.s === 'var') && spelled.has(s.name)
        ? { ...s, name: spelled.get(s.name)! }
        : s;
    const walked = mapStmtExpr(named, rename, go);
    if (walked.s === 'for' && walked.counted !== undefined && spelled.has(walked.counted.name))
      return { ...walked, counted: { ...walked.counted, name: spelled.get(walked.counted.name)! } };
    return walked;
  };
  return body.map(go);
}
