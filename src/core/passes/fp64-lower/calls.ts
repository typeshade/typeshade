import { dslError } from '../../diagnostics/error.js';
import {
  DOUBLE_ONLY_MATH,
  F64_BUILTINS,
  F64_DERIVATIVES,
  F64_VECTOR_BUILTINS,
} from '../../fp64/twins.js';
import { shapeName } from '../../fp64/df64-lib/matrix.js';
import type { Width } from '../../fp64/df64-lib/vector-types.js';
import { isKnownIntrinsic } from '../../intrinsics.js';
import type { Expr } from '../../ir/nodes.js';
import {
  f32T,
  i32T,
  isF64,
  isMat64,
  isVec64,
  typeKey,
  vec2fT,
  vec3fT,
  type ShaderType,
} from '../../ir/types.js';
import type { LowerCtx, Walk } from './context.js';
import { vecOperand } from './lanes.js';
import { mapType } from './mapping.js';
import {
  callHelper,
  pairOperand,
  renormForCancel,
  renormForCancelVec,
  renormVec,
  widen,
} from './pair.js';
import { powerOfLiteral } from './power.js';

type Call = Extract<Expr, { op: 'call' }>;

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

const FROM_SCALAR: Readonly<Record<string, string>> = {
  i32: 'df64_fromI32',
  u32: 'df64_fromU32',
};
const TO_SCALAR: Readonly<Record<string, string>> = {
  f32: 'df64_narrow',
  i32: 'df64_toI32',
  u32: 'df64_toU32',
};

const LANEWISE: ReadonlySet<string> = new Set([...F64_BUILTINS, ...F64_DERIVATIVES]);
const OF_VECTORS: ReadonlySet<string> = new Set([...LANEWISE, ...F64_VECTOR_BUILTINS]);
const OF_SCALARS: ReadonlySet<string> = new Set([...LANEWISE, 'length', 'distance']);

const literalI32 = (value: number): Expr => ({ op: 'lit', type: i32T, value });
const holdsF64 = (t: ShaderType): boolean => isF64(t) || isVec64(t) || isMat64(t);

function widened(x: Expr, ctx: LowerCtx, walk: Walk): Expr {
  if (isF64(x.type)) return walk(x);
  const scalar = x.type.kind === 'scalar' ? x.type.scalar : undefined;
  if (scalar === 'bool') return widen({ op: 'call', type: f32T, fn: 'f32', args: [walk(x)] });
  const helper = FROM_SCALAR[scalar!];
  return helper === undefined ? widen(walk(x)) : callHelper(ctx, helper, vec2fT, [walk(x)]);
}

function widthOf(e: Call): Width | undefined {
  for (const t of [e.type, ...e.args.map((a) => a.type)]) if (isVec64(t)) return t.n;
  return undefined;
}

function vectorCall(e: Call, n: Width, ctx: LowerCtx, walk: Walk): Expr {
  if (e.fn === 'distance') {
    const ends = e.args.map((a) => renormVec(ctx, vecOperand(a, n, ctx, walk), n));
    const span = callHelper(ctx, `df64_v${n}_sub`, mapType({ kind: 'vec64', n }), ends);
    return callHelper(ctx, `df64_v${n}_length`, vec2fT, [span]);
  }
  const lanes = LANEWISE.has(e.fn);
  const args = e.args.map((a) => {
    if (!holdsF64(a.type) && a.type.kind === 'vec') return walk(a);
    if (!lanes && isF64(a.type)) return walk(a);
    const arg = vecOperand(a, n, ctx, walk);
    return PASSES_WORDS_ON.has(e.fn) ? arg : renormForCancelVec(ctx, arg, n);
  });
  return callHelper(ctx, `df64_v${n}_${e.fn}`, mapType(e.type), args);
}

function scalarCall(e: Call, ctx: LowerCtx, walk: Walk): Expr {
  const args = e.args.map((a) => {
    if (a.type.kind === 'scalar' && a.type.scalar === 'i32') return walk(a);
    const arg = pairOperand(a, walk);
    return PASSES_WORDS_ON.has(e.fn) ? arg : renormForCancel(ctx, arg);
  });
  if (e.fn === 'sin' || e.fn === 'cos') {
    const angle = callHelper(ctx, 'df64_reduce', vec3fT, args);
    const quarters = literalI32(e.fn === 'sin' ? 0 : 1);
    return callHelper(ctx, 'df64_sinReduced', vec2fT, [angle, quarters]);
  }
  const helper = e.fn === 'length' ? 'abs' : e.fn;
  return callHelper(ctx, `df64_${helper}`, vec2fT, args);
}

export function lowerCall(written: Call, ctx: LowerCtx, walk: Walk): Expr {
  const e = { ...written, fn: DOUBLE_ONLY_MATH[written.fn] ?? written.fn };
  const [first] = e.args;
  if (e.fn === 'f64') return widened(first!, ctx, walk);
  if (e.fn === 'f64FromParts') return { op: 'construct', type: vec2fT, args: e.args.map(walk) };
  if (e.fn === 'f64Parts') return walk(first!);
  if (first === undefined || !e.args.some((a) => holdsF64(a.type)))
    return { ...e, type: mapType(e.type), args: e.args.map(walk) };
  if (isF64(first.type) && TO_SCALAR[e.fn] !== undefined)
    return callHelper(ctx, TO_SCALAR[e.fn]!, e.type, [walk(first)]);
  if (isMat64(first.type) && (e.fn === 'transpose' || e.fn === 'determinant'))
    return callHelper(ctx, `df64_m${shapeName(first.type)}_${e.fn}`, mapType(e.type), [
      walk(first),
    ]);
  const power = e.fn === 'pow' ? powerOfLiteral(e, ctx, walk) : undefined;
  if (power !== undefined) return power;
  const n = widthOf(e);
  if (n !== undefined && OF_VECTORS.has(e.fn)) return vectorCall(e, n, ctx, walk);
  if (n === undefined && OF_SCALARS.has(e.fn)) return scalarCall(e, ctx, walk);
  if (e.fn !== 'workgroupUniformLoad' && (isKnownIntrinsic(e.fn) || TO_SCALAR[e.fn] !== undefined))
    throw dslError('SD0041', `${e.fn}() on ${typeKey(first.type)} operands`);
  return { ...e, type: mapType(e.type), args: e.args.map(walk) };
}
