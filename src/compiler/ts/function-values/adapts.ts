// Implements: Rule 8.17, Rule 8.18, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { StructLookup } from '../optional.js';
import {
  absentOf,
  logicalTypeKey as typeKey,
  optionalAbsence,
  optionalInner,
  presentOf,
} from '../optional.js';
import { isUnion } from '../union/registry.js';
import { isElastic } from '../lower/omitted-arguments.js';
import type { FunctionSignature } from './registry.js';

function lifts(from: ShaderType, to: ShaderType): boolean {
  const inner = optionalInner(to);
  return (
    inner !== undefined && optionalInner(from) === undefined && typeKey(inner) === typeKey(from)
  );
}

const passes = (from: ShaderType, to: ShaderType): boolean =>
  typeKey(from) === typeKey(to) || lifts(from, to);

const isObject = (t: ShaderType): boolean =>
  t.kind === 'array' || (t.kind === 'struct' && !isUnion(t));

export const liftsObject = (from: FunctionSignature, to: FunctionSignature): boolean =>
  to.params.some((p, i) => {
    const want = from.params[i];
    return want !== undefined && lifts(p, want) && isObject(p);
  });

function holdsId(t: ShaderType): boolean {
  const held = optionalInner(t) ?? t;
  return held.kind === 'array' ? holdsId(held.elem) : typeKey(held) === 'u32';
}

export const handsOnIds = (params: readonly ShaderType[], ret: ShaderType): boolean =>
  params.some(holdsId) || holdsId(ret);

export const passedOn = (from: FunctionSignature, to: FunctionSignature): boolean =>
  handsOnIds(from.params, to.ret.kind === 'void' ? to.ret : from.ret);

const omitted = (t: ShaderType): boolean => ((optionalAbsence(t) ?? 0) & 1) !== 0;

const held = (t: ShaderType): ShaderType => optionalInner(t) ?? t;

export function typescriptTakes(from: FunctionSignature, to: FunctionSignature): boolean {
  if (from.rest !== undefined || to.rest !== undefined) return false;
  const fits = from.params.every((p, i) => {
    const passed = to.params[i];
    if (passed === undefined) return from.omittable?.[i] === true;
    const widened = optionalInner(passed) !== undefined && optionalInner(p) === undefined;
    return (
      typeKey(held(p)) === typeKey(held(passed)) &&
      (!widened || to.omittable?.[i] === true || from.omittable?.[i] === true)
    );
  });
  if (!fits) return false;
  if (to.ret.kind === 'void') return true;
  const absent = optionalInner(from.ret) !== undefined && optionalInner(to.ret) === undefined;
  return !absent && typeKey(held(from.ret)) === typeKey(held(to.ret));
}

export function adapts(
  from: FunctionSignature,
  to: FunctionSignature,
  leftOut: (i: number) => boolean,
): boolean {
  if (isElastic(from) || isElastic(to) || liftsObject(from, to) || passedOn(from, to)) return false;
  return (
    from.params.every((p, i) =>
      i < to.params.length ? passes(to.params[i]!, p) : omitted(p) && leftOut(i),
    ) &&
    (to.ret.kind === 'void' || passes(from.ret, to.ret))
  );
}

export function adaptedArguments(
  from: FunctionSignature,
  given: readonly Expr[],
  struct: StructLookup,
): Expr[] {
  return from.params.map((want, i) => {
    const value = given[i];
    if (value === undefined) return absentOf(want, optionalInner(want)!, struct, 1);
    return lifts(value.type, want) ? presentOf(want, value) : value;
  });
}

export function adaptedResult(result: Expr, to: ShaderType): Expr {
  return lifts(result.type, to) ? presentOf(to, result) : result;
}
