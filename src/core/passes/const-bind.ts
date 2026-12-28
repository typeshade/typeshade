// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr } from '../ir/nodes.js';
import { constValue, type Env } from './const-value.js';

const NO_PROOF = new Set(
  'length,distance,cross,mix,fma,determinant,dot,reflect,faceForward,refract,quantizeToF16,pack2x16float,unpack2x16float'.split(
    ',',
  ),
);

export function checkedOperand(e: Expr, envs: readonly Env[]): Expr | undefined {
  const [env] = envs as [Env];
  const overflow = envs.some((x) => constValue(e, x)?.some((v) => 1 / Math.fround(v) === 0));
  if (e.op === 'index') {
    const t = e.base.type;
    const n =
      t.kind === 'vec'
        ? t.n
        : t.kind === 'mat'
          ? t.cols
          : t.kind === 'array' && !t.sizeOverride
            ? t.size
            : undefined;
    const i = constValue(e.idx, env)?.[0] ?? NaN;
    return n !== undefined && (i < 0 || i >= n) ? e.idx : undefined;
  }
  if (e.op !== 'call') return overflow ? (e as { a: Expr }).a : undefined;
  const { fn, args } = e;
  const k = (i: number): number => constValue(args[i]!, env)?.[0] ?? NaN;
  const hit =
    overflow ||
    (fn === 'ldexp' && k(1) > 128) ||
    ((fn === 'extractBits' || fn === 'insertBits') &&
      k(args.length - 2) + k(args.length - 1) > 32) ||
    (/^bitcast(Vec\d)?F32$/.test(fn)
      ? constValue(args[0]!, env)?.some((v) => (v >>> 23) % 256 === 255)
      : NO_PROOF.has(fn) && args.every((x) => constValue(x, env)));
  return e.declRef === undefined && hit ? args[args.length - 1] : undefined;
}
