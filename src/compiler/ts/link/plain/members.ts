import { isCompound, needsRun } from './values.js';
import type { Value } from './values.js';

const INDEX = /^(0|[1-9]\d*)$/;

export function memberOf(target: Value, key: string): Value {
  if (key === '__proto__') return needsRun('it reads "__proto__"');
  if (target === undefined || target === null) {
    return needsRun(`it reads "${key}" of ${String(target)}`);
  }
  if (typeof target === 'string') {
    if (key === 'length') return target.length;
    if (INDEX.test(key)) return target[Number(key)];
    return inherited(String.prototype, key);
  }
  if (!isCompound(target)) return inherited(Object(target) as object, key);
  switch (target.of) {
    case 'refused':
      return target;
    case 'array':
      if (key === 'length') return target.items.length;
      if (INDEX.test(key)) return target.items[Number(key)];
      return inherited(Array.prototype, key);
    case 'object':
      if (target.fields.has(key)) return target.fields.get(key);
      if (target.open !== undefined) return target.open.missing(key);
      return target.enumeration === true || key in Object.prototype
        ? inherited(Object.prototype, key)
        : undefined;
    case 'namespace':
      return target.member(key);
    default:
      return needsRun(`it reads "${key}" of a ${target.of}`);
  }
}

function inherited(prototype: object, key: string): Value {
  return key in prototype ? { of: 'function' } : needsRun(`it reads "${key}", which is not stated`);
}

export function propertyKeyOf(value: Value): string | undefined {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
}
