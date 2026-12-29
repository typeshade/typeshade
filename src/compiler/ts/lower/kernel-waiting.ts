import type { Expr, Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { inTheUnitNamed, movedInto, movedTempOf, unitOf } from '../sequence/moved.js';

export function asWaitingLoop(
  name: string,
  loop: readonly Stmt[],
  result: Expr,
): { readonly statements: readonly Stmt[]; readonly value: Expr } {
  if (loop.some((s) => movedTempOf(s) !== undefined || unitOf(s) !== undefined))
    throw new Error(`The loop of "${name}" holds a statement that waits for another one.`);
  const value: Expr = { op: 'varref', type: result.type, name };
  const run: Stmt[] = [
    { s: 'var', name, type: result.type },
    ...loop,
    { s: 'assign', target: value, expr: result },
  ];
  return { statements: run.map((s) => movedInto(name, { ...s })), value };
}

export function inTheUnit(owner: Stmt, statements: readonly Stmt[]): Stmt[] {
  const unit = unitOf(owner) ?? statements.map(movedTempOf).find((name) => name !== undefined);
  return unit === undefined ? [...statements] : inTheUnitNamed(unit, statements);
}
