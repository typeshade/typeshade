import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { boolT, i32T, type ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { extremumRefusal } from '../../array-ops.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { pathKey } from '../array-methods/capture-path.js';
import { fixedLengthOf } from '../fixed-length.js';

type ArrayExpr = Expr & { readonly type: ShaderType & { readonly kind: 'array' } };

export function moduleArrayOf(array: Expr, scope: LoweringScope): ArrayExpr | undefined {
  if (array.type.kind !== 'array' || array.type.sizeOverride === undefined) return undefined;
  let name = array.op === 'varref' ? array.name : undefined;
  while (name !== undefined) {
    const binding = scope.resolveIr(name);
    if (binding?.kind === 'modvar') return { op: 'varref', type: array.type, name } as ArrayExpr;
    name = binding?.kind === 'local' && !binding.mutable ? binding.aliasOf : undefined;
  }
  return undefined;
}

export function loopExtremum(
  fn: 'min' | 'max',
  array: ArrayExpr,
  scope: LoweringScope,
): Expr | string | undefined {
  const { elem } = array.type;
  const refusal = extremumRefusal(fn, elem);
  if (refusal !== undefined) return refusal;
  const bound = fixedLengthOf(array.type, 'i32', scope)!;
  const int = (value: number): Expr => ({ op: 'lit', type: i32T, value });
  const i: Expr = { op: 'varref', type: i32T, name: 'i' };
  const best: Expr = { op: 'varref', type: elem, name: 'best' };
  const at = (idx: Expr): Expr => ({ op: 'index', type: elem, base: array, idx });
  const build = (name: string): FuncDecl => ({
    name,
    params: [],
    ret: elem,
    body: [
      { s: 'var', name: 'best', type: elem, init: at(int(0)) },
      {
        s: 'for',
        init: { s: 'var', name: 'i', type: i32T, init: int(1) },
        cond: { op: 'compare', type: boolT, cop: '<', a: i, b: bound },
        update: {
          s: 'assign',
          target: i,
          expr: { op: 'binop', type: i32T, bop: '+', a: i, b: int(1) },
        },
        body: [
          {
            s: 'assign',
            target: best,
            expr: { op: 'call', type: elem, fn, args: [best, at(i)] },
          },
        ],
      },
      { s: 'return', expr: best },
    ],
  });
  const key = ['array', fn, typeKey(array.type), pathKey(array)].join('|');
  const built = scope.buildFunction(key, `array_${fn}`, `${fn}(…)`, [], build);
  return built === undefined
    ? undefined
    : { op: 'call', type: elem, fn: built.name, args: [], declRef: built };
}
