import type { Expr, Stmt } from '../../ir/nodes.js';

export function collectWrittenParams(
  body: readonly Stmt[],
  params: ReadonlySet<string>,
  into: Set<string>,
): void {
  const shadowed = new Set<string>();
  const walk = (b: readonly Stmt[]): void => {
    for (const s of b) {
      if (s.s === 'let' || s.s === 'var') shadowed.add(s.name);
      else if (s.s === 'assign' || s.s === 'assignOp') {
        let t: Expr = s.target;
        while (t.op === 'member' || t.op === 'index') t = t.base;
        if (t.op === 'param' && params.has(t.name)) into.add(t.name);
      } else if (s.s === 'if') {
        s.arms.forEach((a) => walk(a.body));
        if (s.elseBody) walk(s.elseBody);
      } else if (s.s === 'switch') {
        s.cases.forEach((c) => walk(c.body));
        if (s.defaultBody) walk(s.defaultBody);
      } else if (s.s === 'for') {
        walk([s.init, s.update, ...s.body]);
      }
    }
  };
  walk(body);
  void shadowed;
}
