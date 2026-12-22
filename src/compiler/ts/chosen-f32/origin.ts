import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { abstractLiteralOf } from '../abstract-const.js';
import { writeRules, type Binding } from '../binding-model.js';
import { STATED_TYPE } from '../stated-type.js';
import { optionalInner } from '../optional.js';
import { inferredOfExpr, resultKeyOf } from '../use-inference.js';
import { valuesHeldBy } from './held-value.js';

export type F32Origin = 'chosen' | 'number' | 'authored';

interface Names {
  resolveIr(name: string): Binding | undefined;
}

const chosenBindings = new WeakSet<Binding>();
const settledExprs = new WeakMap<Expr, F32Origin>();
const results = new WeakMap<object, { readonly of: FuncDecl; readonly origin: F32Origin }>();

export function holdsF32(type: ShaderType): boolean {
  if (type.kind === 'array') return holdsF32(type.elem);
  const inner = optionalInner(type);
  if (inner !== undefined) return holdsF32(inner);
  return type.kind === 'scalar' && type.scalar === 'f32';
}

const isCount = (type: ShaderType): boolean =>
  type.kind === 'scalar' && ['bool', 'i32', 'u32'].includes(type.scalar);

export function together(origins: readonly F32Origin[]): F32Origin {
  if (origins.length === 0 || origins.includes('authored')) return 'authored';
  return origins.includes('chosen') ? 'chosen' : 'number';
}

const statesType = (e: Expr): boolean =>
  (e.op === 'construct' && optionalInner(e.type) === undefined) ||
  (e.op === 'call' && e.declRef === undefined && STATED_TYPE.test(e.fn));

export function f32OriginOf(e: Expr, names: Names): F32Origin {
  const settled = settledExprs.get(e);
  if (settled !== undefined) return settled;
  const values = valuesHeldBy(e);
  if (values !== undefined) return together(values.map((value) => f32OriginOf(value, names)));
  const read = inferredOfExpr(e);
  if (read !== undefined && (read.type === undefined || read.open === true)) return 'chosen';
  if (e.op === 'lit') return typeof e.value === 'number' ? 'number' : 'authored';
  if (abstractLiteralOf(e) !== undefined) return 'number';
  if (e.op === 'varref' || e.op === 'param') {
    const binding = names.resolveIr(e.name);
    return binding !== undefined && isChosenBinding(binding) ? 'chosen' : 'authored';
  }
  if (e.op === 'call' && e.declRef !== undefined) {
    return results.get(resultKeyOf(e.declRef))?.origin ?? 'authored';
  }
  if (statesType(e)) return 'authored';
  const parts: F32Origin[] = [];
  mapChildren(e, (child) => {
    if (holdsF32(child.type)) parts.push(f32OriginOf(child, names));
    else if (!isCount(child.type)) parts.push('authored');
    return child;
  });
  return together(parts);
}

export function settleF32Origin(e: Expr, origin: F32Origin): Expr {
  settledExprs.set(e, origin);
  return e;
}

export function isChosenBinding(binding: Binding): boolean {
  const rules = writeRules(binding);
  const { inferred } = rules;
  return chosenBindings.has(rules) || (inferred !== undefined && inferred.type === undefined);
}

export function markChosenBinding(binding: Binding | undefined): void {
  if (binding !== undefined && holdsF32(binding.type)) chosenBindings.add(writeRules(binding));
}

export function noteResultOrigin(fn: FuncDecl, origin: F32Origin): void {
  const key = resultKeyOf(fn);
  const before = results.get(key);
  const joined = before?.of === fn ? together([before.origin, origin]) : origin;
  results.set(key, { of: fn, origin: joined });
}
