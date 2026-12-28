// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';

export type Steps = readonly (string | number | undefined)[];

export function stepsOfPlace(e: Expr): Steps {
  const steps: (string | number | undefined)[] = [];
  for (let at = e; at.op === 'member' || at.op === 'index'; at = at.base) {
    if (at.op === 'member') steps.unshift(at.field);
    else
      steps.unshift(
        at.idx.op === 'lit' && typeof at.idx.value === 'number' ? at.idx.value : undefined,
      );
  }
  return steps;
}

export function partAtOnce(x: Steps, y: Steps): boolean {
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const p = x[i];
    const q = y[i];
    if (typeof p === 'string' || typeof q === 'string') {
      if (p !== q) return true;
    } else if (p !== undefined && q !== undefined && p !== q) return true;
  }
  return false;
}

export function partsReadOf(f: FuncDecl, name: string): readonly Steps[] {
  const parts: Steps[] = [];
  const visit = (e: Expr): void => {
    let root = e;
    while (root.op === 'member' || root.op === 'index') {
      if (root.op === 'index') visit(root.idx);
      root = root.base;
    }
    if ((root.op === 'param' || root.op === 'varref') && root.name === name)
      parts.push(stepsOfPlace(e));
    else mapChildren(root, (c) => (visit(c), c));
  };
  for (const s of f.body) eachStmtExpr(s, visit);
  return parts;
}
