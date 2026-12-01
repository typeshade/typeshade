export const MISSING_MEMBERS_CODES: ReadonlySet<number> = new Set([2739, 2740, 2741]);

export const ruleCodeOf = (code: number | string): number | string =>
  typeof code === 'number' && MISSING_MEMBERS_CODES.has(code) ? 2322 : code;
