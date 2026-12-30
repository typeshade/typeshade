import type { Expr, Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import {
  inTheUnitNamed,
  movedInto,
  movedTempOf,
  runningInItsArm,
  unitOf,
} from '../sequence/moved.js';

export function asWaitingLoop(
  name: string,
  loop: readonly Stmt[],
  result: Expr,
  isInArm: boolean,
): { readonly statements: readonly Stmt[]; readonly value: Expr } {
  if (loop.some((s) => movedTempOf(s) !== undefined || unitOf(s) !== undefined))
    throw new Error(`The loop of "${name}" holds a statement that waits for another one.`);
  const value: Expr = { op: 'varref', type: result.type, name };
  const run: Stmt[] = [
    { s: 'var', name, type: result.type },
    ...loop,
    { s: 'assign', target: value, expr: result },
  ];
  const waiting = run.map((s) => movedInto(name, { ...s }));
  if (isInArm) waiting.forEach(runningInItsArm);
  return { statements: waiting, value };
}

export function inTheUnit(owner: Stmt, statements: readonly Stmt[]): Stmt[] {
  const unit = unitOf(owner) ?? statements.map(movedTempOf).find((name) => name !== undefined);
  return unit === undefined ? [...statements] : inTheUnitNamed(unit, statements);
}

export function unitsOf(body: readonly Stmt[]): Stmt[][] {
  const runs: Stmt[][] = [];
  for (const s of body) {
    const run = runs.at(-1);
    const unit = unitOf(s);
    if (run !== undefined && unit !== undefined && unitOf(run[0]!) === unit) run.push(s);
    else runs.push([s]);
  }
  return runs;
}

export const unitOfLast = (body: readonly Stmt[]): readonly Stmt[] => unitsOf(body).at(-1) ?? [];
