import type { Step } from './bindings.js';
import { evaluate } from './expressions.js';
import type { ExpressionContext } from './expressions.js';
import { memberOf, propertyKeyOf } from './members.js';
import { isCompound, isRefused, needsRun } from './values.js';
import type { Value } from './values.js';

function step(value: Value, next: Step, context: ExpressionContext): Value {
  if (isRefused(value)) return value;
  if ('rest' in next) {
    if (next.rest === 'array') {
      return isCompound(value) && value.of === 'array'
        ? { of: 'array', items: value.items.slice(next.from) }
        : needsRun('it spreads a value that is not an array');
    }
    if (!isCompound(value) || value.of !== 'object') {
      return needsRun('it spreads a value that is not an object');
    }
    if (value.open !== undefined) return needsRun(`it spreads "${value.open.name}"`);
    if (next.computed) return needsRun('it takes the rest of an object beside a computed key');
    const fields = new Map([...value.fields].filter(([key]) => !next.without.includes(key)));
    return { of: 'object', fields };
  }
  const key = typeof next.key === 'string' ? next.key : propertyKeyOf(evaluate(next.key, context));
  if (key === undefined) return needsRun('it has a key that is not a string or a number');
  const listed = next.ofList ? listOf(value) : value;
  const found = memberOf(listed, key);
  return found === undefined && next.fallback !== undefined
    ? evaluate(next.fallback, context)
    : found;
}

function listOf(value: Value): Value {
  if (typeof value === 'string') return { of: 'array', items: Array.from(value) };
  return isRefused(value) || (isCompound(value) && value.of === 'array')
    ? value
    : needsRun('it destructures a value that is not a list');
}

export function patternValue(
  value: Value,
  steps: readonly Step[],
  context: ExpressionContext,
): Value {
  return steps.reduce<Value>((current, next) => step(current, next, context), value);
}
