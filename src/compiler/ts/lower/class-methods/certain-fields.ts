export const UNREACHED = 'unreached';

export type CertainFields = ReadonlySet<string> | typeof UNREACHED;

export const holds = (fields: CertainFields, field: string): boolean =>
  fields === UNREACHED || fields.has(field);

export const adding = (fields: CertainFields, more: Iterable<string>): CertainFields =>
  fields === UNREACHED ? fields : new Set([...fields, ...more]);

export function onEveryPath(paths: readonly CertainFields[]): CertainFields {
  const [first, ...others] = paths.filter((p) => p !== UNREACHED);
  if (first === undefined) return UNREACHED;
  return new Set([...first].filter((field) => others.every((p) => p.has(field))));
}
