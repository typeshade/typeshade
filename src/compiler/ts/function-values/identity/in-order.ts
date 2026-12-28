// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { boolT } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';

export function inOrder(
  key: string,
  inputs: readonly [Expr, Expr],
  scope: LoweringScope,
  build: (a: Expr, b: Expr) => Expr | undefined,
): Expr | undefined {
  let failed = false;
  const built = scope.buildFunction(
    key,
    'compare_functions',
    'function comparison',
    [],
    (name): FuncDecl => {
      const params = inputs.map((v, i) => ({ name: `v${String(i)}`, type: v.type }));
      const [a, b] = params.map((p): Expr => ({ op: 'param', ...p }));
      const result = build(a!, b!);
      failed = result === undefined;
      const value: Expr = result ?? { op: 'lit', type: boolT, value: false };
      return { name, params, ret: boolT, body: [{ s: 'return', expr: value }] };
    },
  );
  if (built === undefined || failed) return undefined;
  return { op: 'call', type: boolT, fn: built.name, args: [...inputs], declRef: built };
}
