// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { boolT, typeKey } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { comparedAs } from './origin.js';

export function inOrder(
  inputs: readonly [Expr, Expr],
  scope: LoweringScope,
  build: (a: Expr, b: Expr) => Expr | undefined,
): Expr | undefined {
  const args = inputs.filter((v) => comparedAs(v) === undefined);
  const params = args.map((v, i) => ({ name: `v${String(i)}`, type: v.type }));
  const [a, b] = inputs.map((v): Expr => {
    const at = args.indexOf(v);
    return at < 0 ? v : { op: 'param', ...params[at]! };
  });
  const result = build(a!, b!);
  if (result === undefined) return undefined;
  const body = JSON.stringify(result, (key, value: unknown) =>
    key === 'declRef' ? undefined : value,
  );
  const built = scope.buildFunction(
    `compare|${params.map((p) => typeKey(p.type)).join('|')}|${body}`,
    'compare_functions',
    'function comparison',
    [],
    (name): FuncDecl => ({ name, params, ret: boolT, body: [{ s: 'return', expr: result }] }),
  );
  return built && { op: 'call', type: boolT, fn: built.name, args, declRef: built };
}
