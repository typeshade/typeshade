export const EXPLAIN_FORMATS = ['text', 'json'] as const;
export type ExplainFormat = (typeof EXPLAIN_FORMATS)[number];

export const DRIVERS = ['fxc'] as const;
export type DriverName = (typeof DRIVERS)[number];
