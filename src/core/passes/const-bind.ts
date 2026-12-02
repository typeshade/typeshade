// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr } from '../ir/nodes.js';
import { constValue, type Env } from './const-value.js';

const NO_PROOF = new Set(
  'length,distance,cross,mix,fma,determinant,dot,reflect,faceForward,refract,quantizeToF16,pack2x16float,unpack2x16float'.split(
    ',',
  ),
);

function checkedKnown(e: Expr, env: Env): Expr | undefined {
  const overflow = constValue(e, env)?.some((v) => !Number.isFinite(Math.fround(v)));
  if (e.op === 'index') {
    const t = e.base.type;
    const n = t.kind === 'vec' ? t.n : t.kind === 'array' && !t.sizeOverride ? t.size : undefined;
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
    (fn === 'bitcastF32'
      ? (k(0) >>> 23) % 256 === 255
      : NO_PROOF.has(fn) && args.every((x) => constValue(x, env)));
  return e.declRef === undefined && hit ? args[args.length - 1] : undefined;
}

function isConstShape(e: Expr): boolean {
  switch (e.op) {
    case 'lit':
    case 'constref':
      return true;
    case 'unop':
      return isConstShape(e.a);
    case 'binop':
      return isConstShape(e.a) && isConstShape(e.b);
    case 'construct':
      return e.args.every(isConstShape);
    case 'call':
      return e.declRef === undefined && e.args.every(isConstShape);
    default:
      return false;
  }
}

function floatResult(e: Expr): boolean {
  const t = e.type;
  const elem = t.kind === 'scalar' ? t.scalar : t.kind === 'vec' ? t.elem : undefined;
  return elem === 'f32' || elem === 'f16';
}

export function checkedOperand(e: Expr, env: Env): Expr | undefined {
  const known = checkedKnown(e, env);
  if (known !== undefined || e.op !== 'call' || e.declRef !== undefined) return known;
  if (!floatResult(e) || e.args.length === 0 || !e.args.every(isConstShape)) return undefined;
  return constValue(e, env) === undefined ? e.args[e.args.length - 1] : undefined;
}
