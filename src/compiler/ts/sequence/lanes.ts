import type { Stmt } from '../../../core/ir/nodes.js';
import { lanesOf } from './moved.js';

export type Lane = Extract<Stmt, { s: 'assign' }>;

export function lanesAfter(statements: readonly Stmt[], at: number): Lane[] {
  const lanes: Lane[] = [];
  const snapshot = lanesOf(statements[at]!);
  if (snapshot === undefined) return lanes;
  for (const s of statements.slice(at + 1)) {
    if (s.s !== 'assign' || lanesOf(s) !== snapshot) break;
    lanes.push(s);
  }
  return lanes;
}
