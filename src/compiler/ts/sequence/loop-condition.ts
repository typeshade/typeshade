import type { Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { boolT } from '../../../core/ir/types.js';
import { stores, type Fn } from './writes.js';

type For = Extract<Stmt, { s: 'for' }>;

export function testedInOrder(s: For, fn: Fn): For {
  if (!stores(s.cond, fn)) return s;
  const { counted: _, ...open } = s;
  const leave: Stmt = {
    s: 'if',
    arms: [{ cond: s.cond, body: [] }],
    elseBody: [{ s: 'break' }],
    ...(s.span !== undefined ? { span: s.span } : {}),
  };
  return { ...open, cond: { op: 'lit', type: boolT, value: true }, body: [leave, ...s.body] };
}
