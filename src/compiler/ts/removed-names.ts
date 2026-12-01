// Implements: change 0112 (changes/0112-one-spelling.md, sections 1 to 3).

export const REMOVED_CALLS: Readonly<Record<string, string>> = {
  arrayLength: 'xs.length',
  log10: 'Math.log10',
  log1p: 'Math.log1p',
  expm1: 'Math.expm1',
  cbrt: 'Math.cbrt',
  hypot: 'Math.hypot',
  sum: 'xs.reduce((a, b) => a + b)',
  none: '!xs.some(p)',
  pow: 'a ** b',
};

export const REMOVED_CONSTANTS: Readonly<Record<string, string>> = {
  PI: 'Math.PI',
  E: 'Math.E',
  LN2: 'Math.LN2',
  LN10: 'Math.LN10',
  LOG2E: 'Math.LOG2E',
  LOG10E: 'Math.LOG10E',
};

export const REMOVED_FOLDS: Readonly<Record<'any' | 'all', string>> = {
  any: 'xs.some(p)',
  all: 'xs.every(p)',
};

const has = (table: Readonly<Record<string, string>>, name: string): boolean =>
  Object.prototype.hasOwnProperty.call(table, name);

export const isRemovedCall = (name: string): boolean => has(REMOVED_CALLS, name);

export const isRemovedConstant = (name: string): boolean => has(REMOVED_CONSTANTS, name);

export function removedCallSentence(name: string): string | undefined {
  return has(REMOVED_CALLS, name)
    ? `${name} was removed: write ${REMOVED_CALLS[name]}.`
    : undefined;
}

export function removedConstantSentence(name: string): string | undefined {
  return has(REMOVED_CONSTANTS, name)
    ? `${name} was removed: write ${REMOVED_CONSTANTS[name]}.`
    : undefined;
}

export function removedFoldSentence(name: 'any' | 'all', count: number): string {
  const fold = count > 1 ? `; the array fold was removed: write ${REMOVED_FOLDS[name]}` : '';
  return `${name} expects 1 argument, got ${String(count)}${fold}.`;
}
