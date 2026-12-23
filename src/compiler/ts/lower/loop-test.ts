// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { boolT } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { inWrittenOrder } from './written-order.js';
import { withSpan } from '../span.js';

const inTest = new WeakSet<LoweringScope>();

export const hoistsInLoopTest = (scope: LoweringScope): boolean => inTest.has(scope);

export interface LoopTest {
  readonly cond: Expr;
  readonly setup: readonly Stmt[];
}

export function lowerLoopTest(
  scope: LoweringScope,
  lower: () => Expr | undefined,
): LoopTest | undefined {
  const mark = scope.hoistMark();
  const outer = inTest.has(scope);
  inTest.add(scope);
  try {
    const cond = scope.withHoisting(false, lower);
    const setup = scope.takeHoisted(mark);
    if (cond === undefined) return undefined;
    const ordered = inWrittenOrder(setup, [{ s: 'return', expr: cond }], scope);
    const tested = ordered.pop() as Stmt & { s: 'return' };
    return { cond: tested.expr!, setup: ordered };
  } finally {
    if (!outer) inTest.delete(scope);
  }
}

export function testedInBody(
  test: LoopTest,
  body: readonly Stmt[],
  node: Node,
  sourceFile: SourceFile,
): { readonly cond: Expr; readonly body: readonly Stmt[] } {
  if (test.setup.length === 0) return { cond: test.cond, body };
  const leave: Stmt = {
    s: 'if',
    arms: [{ cond: test.cond, body: [] }],
    elseBody: [{ s: 'break' }],
  };
  const head = [...test.setup, leave];
  for (const s of head) withSpan(s, sourceFile, node);
  return { cond: { op: 'lit', type: boolT, value: true }, body: [...head, ...body] };
}
