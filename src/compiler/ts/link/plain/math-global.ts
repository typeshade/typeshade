import { needsRun } from './values.js';
import type { ObjectValue, Value } from './values.js';

const CONSTANTS = ['E', 'LN10', 'LN2', 'LOG10E', 'LOG2E', 'PI', 'SQRT1_2', 'SQRT2'] as const;

const FUNCTIONS = [
  'abs',
  'acos',
  'acosh',
  'asin',
  'asinh',
  'atan',
  'atan2',
  'atanh',
  'cbrt',
  'ceil',
  'clz32',
  'cos',
  'cosh',
  'exp',
  'expm1',
  'floor',
  'fround',
  'hypot',
  'imul',
  'log',
  'log10',
  'log1p',
  'log2',
  'max',
  'min',
  'pow',
  'round',
  'sign',
  'sin',
  'sinh',
  'sqrt',
  'tan',
  'tanh',
  'trunc',
] as const;

export const MATH_GLOBAL: ObjectValue = {
  of: 'object',
  open: { name: 'Math', missing: (key) => needsRun(`it needs a run of "Math.${key}"`) },
  fields: new Map<string, Value>([
    ...CONSTANTS.map((name): [string, Value] => [name, Math[name]]),
    ...FUNCTIONS.map((name): [string, Value] => [
      name,
      { of: 'function', builtin: Math[name] as (...args: unknown[]) => unknown },
    ]),
  ]),
};
