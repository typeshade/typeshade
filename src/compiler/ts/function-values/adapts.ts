// Implements: Rule 8.17, Rule 8.18, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { ShaderType } from '../../../core/ir/types.js';
import { keepsIds, keyFlow, passesResult, signatureFlow } from '../key-flow.js';
import { logicalTypeKey as typeKey, optionalAbsence, optionalInner } from '../optional.js';
import { isUnion } from '../union/registry.js';
import { isElastic } from '../lower/omitted-arguments.js';
import { functionValueSignature, isFunctionValue, type FunctionSignature } from './registry.js';

const held = (t: ShaderType): ShaderType => optionalInner(t) ?? t;

const absent = (t: ShaderType): number => optionalAbsence(t) ?? 0;

const absentElsewhere = (from: ShaderType, to: ShaderType): number => absent(from) & ~absent(to);

const never = (): boolean => false;

function passes(from: ShaderType, to: ShaderType): boolean {
  if (absentElsewhere(from, to) !== 0) return false;
  const [mine, theirs] = [held(from), held(to)];
  if (isFunctionValue(mine) && typeKey(mine) !== typeKey(theirs) && likeButForKeys(from, to)) {
    return true;
  }
  if (!keepsIds(keyFlow(from, to))) return false;
  if (typeKey(mine) === typeKey(theirs)) return true;
  const [own, wanted] = [functionValueSignature(from), functionValueSignature(theirs)];
  return own !== undefined && wanted !== undefined && adapts(own, wanted, never);
}

const isObject = (t: ShaderType): boolean =>
  t.kind === 'array' || (t.kind === 'struct' && !isUnion(t) && !isFunctionValue(t));

export const copiesObject = (from: FunctionSignature, to: FunctionSignature): boolean =>
  to.params.some((p, i) => {
    const want = from.params[i];
    return want !== undefined && absent(p) !== absent(want) && isObject(held(p));
  });

const likeType = (from: ShaderType, to: ShaderType): boolean =>
  typeKey(from) === typeKey(to) ||
  (isFunctionValue(from) &&
    isFunctionValue(to) &&
    typescriptTakes(functionValueSignature(from)!, functionValueSignature(to)!));

export function typescriptTakes(from: FunctionSignature, to: FunctionSignature): boolean {
  if (from.rest !== undefined || to.rest !== undefined) return false;
  if (signatureFlow(from, to) === 'none') return false;
  const fits = from.params.every((p, i) => {
    const passed = to.params[i];
    if (passed === undefined) return from.omittable?.[i] === true;
    const omitted = to.omittable?.[i] === true || from.omittable?.[i] === true ? 1 : 0;
    return likeType(held(passed), held(p)) && (absentElsewhere(passed, p) & ~omitted) === 0;
  });
  if (!fits) return false;
  if (to.ret.kind === 'void') return true;
  return likeType(held(from.ret), held(to.ret)) && absentElsewhere(from.ret, to.ret) === 0;
}

export function adapts(
  from: FunctionSignature,
  to: FunctionSignature,
  leftOut: (i: number) => boolean,
): boolean {
  if (isElastic(from) || isElastic(to) || copiesObject(from, to)) return false;
  return (
    from.params.every((p, i) =>
      i < to.params.length ? passes(to.params[i]!, p) : (absent(p) & 1) !== 0 && leftOut(i),
    ) &&
    (to.ret.kind === 'void' || passes(from.ret, to.ret))
  );
}

function sameShape(from: FunctionSignature, to: FunctionSignature): boolean {
  const like = (a: ShaderType, b: ShaderType): boolean => {
    if (typeKey(a) === typeKey(b)) return true;
    const [own, wanted] = [functionValueSignature(held(a)), functionValueSignature(held(b))];
    return (
      own !== undefined && wanted !== undefined && absent(a) === absent(b) && sameShape(own, wanted)
    );
  };
  const omittable = (s: FunctionSignature): string =>
    s.params.map((_, i) => s.omittable?.[i] === true).join();
  return (
    from.rest === undefined &&
    to.rest === undefined &&
    from.params.length === to.params.length &&
    omittable(from) === omittable(to) &&
    from.params.every((p, i) => like(p, to.params[i]!)) &&
    like(from.ret, to.ret)
  );
}

export const sameButForKeys = (from: FunctionSignature, to: FunctionSignature): boolean =>
  sameShape(from, to) &&
  signatureFlow(from, to) !== 'none' &&
  (!isUnion(held(from.ret)) || keepsIds(keyFlow(from.ret, to.ret)));

export function likeButForKeys(from: ShaderType, to: ShaderType): boolean {
  if (typeKey(from) === typeKey(to)) return true;
  if (absentElsewhere(from, to) !== 0) return false;
  const [own, wanted] = [functionValueSignature(held(from)), functionValueSignature(held(to))];
  return own !== undefined && wanted !== undefined && sameButForKeys(own, wanted);
}

export const givesResult = (from: ShaderType, to: ShaderType): boolean =>
  passesResult(from, to) ||
  (keyFlow(from, to) !== 'none' && isFunctionValue(held(from)) && likeButForKeys(from, to));

const fixedTo = (count: number, to: FunctionSignature): FunctionSignature => ({
  ...to,
  params: to.params.slice(0, count),
});

export const dropsOnly = (from: FunctionSignature, to: FunctionSignature): boolean =>
  from.params.length < to.params.length && sameButForKeys(from, fixedTo(from.params.length, to));

export function staysOneFunction(from: FunctionSignature, to: FunctionSignature): boolean {
  if (sameButForKeys(from, to)) return true;
  const flow = signatureFlow(from, fixedTo(from.params.length, to));
  return dropsOnly(from, to) && (flow === 'other-ids' || (flow === 'equal-ids' && isElastic(to)));
}
