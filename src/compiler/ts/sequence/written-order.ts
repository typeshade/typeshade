// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../core/ir/nodes.js';

const WRITTEN = '__writtenOrder';
type Ordered = Expr & { [WRITTEN]?: readonly number[] };

export function markWrittenOrder(node: Expr, written: readonly number[]): Expr {
  if (written.some((arg, i) => arg !== i)) (node as Ordered)[WRITTEN] = written;
  return node;
}

export function stripWrittenOrder(e: Expr): void {
  delete (e as Ordered)[WRITTEN];
}

export function inWrittenOrder(
  node: Extract<Expr, { op: 'construct' }>,
  sequence: (values: readonly Expr[]) => readonly Expr[],
): readonly Expr[] {
  const written = (node as Ordered)[WRITTEN];
  if (written === undefined) return sequence(node.args);
  const done = sequence(written.map((arg) => node.args[arg]!));
  const args = [...node.args];
  written.forEach((arg, i) => (args[arg] = done[i]!));
  return args;
}
