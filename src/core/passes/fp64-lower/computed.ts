import { isBuiltinCall } from '../../builtin-ids.js';
import { splitF64 } from '../../fp64/df64-lib/split.js';
import {
  DOUBLE_ONLY_MATH,
  F64_BUILTINS,
  F64_DERIVATIVES,
  F64_VECTOR_BUILTINS,
} from '../../fp64/twins.js';
import type { Expr } from '../../ir/nodes.js';
import { exactScaleOf } from './literals.js';
import { holdsF64 } from './usage.js';

const HANDS_WORDS_ON: ReadonlySet<string> = new Set([
  'abs',
  'clamp',
  'f64',
  'faceForward',
  'ldexp',
  'max',
  'min',
  'pow',
  'saturate',
  'transpose',
]);

export const F64_MATH: ReadonlySet<string> = new Set([
  ...F64_BUILTINS,
  ...F64_VECTOR_BUILTINS,
  ...F64_DERIVATIVES,
  ...Object.keys(DOUBLE_ONLY_MATH),
]);

export function loadsOf(x: Expr): readonly Expr[] {
  if (!holdsF64(x.type)) return [];
  switch (x.op) {
    case 'lit':
      return splitF64(x.value as number)[1] === 0 ? [] : [x];
    case 'binop': {
      const scale = exactScaleOf(x);
      return scale === undefined ? [] : loadsOf(scale.of);
    }
    case 'unop':
      return loadsOf(x.a);
    case 'select':
      return [...loadsOf(x.ifTrue), ...loadsOf(x.ifFalse)];
    case 'construct':
      return x.args.flatMap(loadsOf);
    case 'member':
    case 'index':
      return holdsF64(x.base.type) ? loadsOf(x.base) : [x];
    case 'call':
      if (!isBuiltinCall(x)) return [x];
      if (HANDS_WORDS_ON.has(x.fn)) return x.args.flatMap(loadsOf);
      return F64_MATH.has(x.fn) || x.fn === 'determinant' ? [] : [x];
    default:
      return [x];
  }
}

export const isComputed = (x: Expr, names: ReadonlySet<string>): boolean =>
  loadsOf(x).every((load) => load.op === 'varref' && names.has(load.name));
