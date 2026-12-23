import { isBuiltinCall } from '../../builtin-ids.js';
import { F64_DERIVATIVES } from '../../fp64/twins.js';
import type { BinOp, Expr } from '../../ir/nodes.js';
import { F64_MATH } from './computed.js';
import { exactScaleOf, literalPowerOf } from './literals.js';

const CANCELLING: ReadonlySet<BinOp> = new Set(['-', '/', '%']);

const PASSES_WORDS_ON: ReadonlySet<string> = new Set([
  ...F64_DERIVATIVES,
  'abs',
  'ceil',
  'clamp',
  'cross',
  'degrees',
  'dot',
  'faceForward',
  'floor',
  'fma',
  'ldexp',
  'length',
  'max',
  'min',
  'radians',
  'reflect',
  'refract',
  'saturate',
  'sign',
  'sqrt',
  'step',
  'trunc',
]);

export function cancels(e: Expr): boolean {
  if (e.op === 'binop') return CANCELLING.has(e.bop) && exactScaleOf(e) === undefined;
  if (e.op !== 'call' || !isBuiltinCall(e) || !F64_MATH.has(e.fn)) return false;
  const power = literalPowerOf(e);
  return power === undefined ? !PASSES_WORDS_ON.has(e.fn) : power < 0;
}
