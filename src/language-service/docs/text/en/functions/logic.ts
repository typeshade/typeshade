import type { DocTexts } from '../../types.js';

export const LOGIC_TEXTS: DocTexts = {
  any: 'Whether any component of the vector of bools `v` is true: `any(a < b)`. A scalar bool passes through. Over an array, write `xs.some((x) => ...)`.',
  all: 'Whether every component of the vector of bools `v` is true: `all(a === b)`. A scalar bool passes through. Over an array, write `xs.every((x) => ...)`.',
  select:
    "Returns `trueValue` where `cond` is true and `falseValue` where it is false, in WGSL's argument order: the condition comes last. A call: `falseValue`, `trueValue` and `cond` are all evaluated, in that order. Write `cond ? trueValue : falseValue` to evaluate one arm.",
};
