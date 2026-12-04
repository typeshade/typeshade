import { isZeroValue, zeroArrayOf } from './large-zero/marker.js';
import type { Expr, FuncDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { i32T } from '../../core/ir/types.js';
import { authorTypeText } from './context.js';

export function arraySize(t: ShaderType): number | undefined {
  return t.kind === 'array' ? t.size : undefined;
}

export function unrollMinMax(fn: 'min' | 'max', xs: Expr): Expr | string {
  const n = arraySize(xs.type);
  if (n === undefined) return `${fn}(xs) needs a fixed-size array.`;
  const elem = xs.type.kind === 'array' ? xs.type.elem : undefined;
  if (!elem) return `${fn}(xs) needs an array.`;
  const numeric =
    (elem.kind === 'scalar' && elem.scalar !== 'bool') ||
    (elem.kind === 'vec' && elem.elem !== 'bool') ||
    elem.kind === 'f64' ||
    elem.kind === 'vec64';
  if (!numeric)
    return `${fn}(xs) cannot compare ${authorTypeText(elem)} elements. Pass an array of numeric scalars or vectors.`;
  let acc: Expr = { op: 'index', type: elem, base: xs, idx: { op: 'lit', type: i32T, value: 0 } };
  for (let i = 1; i < n; i++) {
    acc = {
      op: 'call',
      type: elem,
      fn,
      args: [acc, { op: 'index', type: elem, base: xs, idx: { op: 'lit', type: i32T, value: i } }],
    };
  }
  return acc;
}

export function unrollZip(
  xs: Expr,
  ys: Expr,
  fn: FuncDecl,
  leading: readonly Expr[] = [],
): Expr | string {
  const nx = arraySize(xs.type);
  const ny = arraySize(ys.type);
  if (nx === undefined || ny === undefined) return 'zip needs fixed-size arrays.';
  if (nx !== ny) return `zip length mismatch: ${nx} vs ${ny}.`;
  const xe = xs.type.kind === 'array' ? xs.type.elem : undefined;
  const ye = ys.type.kind === 'array' ? ys.type.elem : undefined;
  if (!xe || !ye) return 'zip needs arrays.';
  const args: Expr[] = [];
  for (let i = 0; i < nx; i++) {
    args.push({
      op: 'call',
      type: fn.ret,
      fn: fn.name,
      args: [
        ...leading,
        { op: 'index', type: xe, base: xs, idx: { op: 'lit', type: i32T, value: i } },
        { op: 'index', type: ye, base: ys, idx: { op: 'lit', type: i32T, value: i } },
      ],
      declRef: fn,
    });
  }
  return { op: 'construct', type: { kind: 'array', elem: fn.ret, size: nx }, args };
}

export function fillArray(elem: ShaderType, n: number, v: Expr): Expr {
  if (isZeroValue(v)) return zeroArrayOf({ kind: 'array', elem, size: n }, v);
  return {
    op: 'construct',
    type: { kind: 'array', elem, size: n },
    args: Array.from({ length: n }, () => v),
  };
}
