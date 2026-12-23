const and = (xs: readonly string[]): string =>
  xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

export const keyRefusal = (
  prefix: string,
  name: string,
  owner: string,
  takes: readonly string[],
): string =>
  `${prefix} sets ${name}, which ${owner} does not take; ${owner} takes the ${takes.length === 1 ? 'key' : 'keys'} ${and(takes)}.`;

export function refuseUnknownKey(
  call: string,
  owner: string,
  options: object,
  table: Record<string, true>,
  path = '',
): void {
  const keys = Object.keys(table);
  const key = Object.keys(options).find((k) => !keys.includes(k));
  if (key !== undefined) throw new TypeError(keyRefusal(call, path + key, owner, keys));
}
