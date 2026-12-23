import { refuseUnknownChunkKey, refuseUnknownFuseKey } from '../option-keys.js';

export function checkKey(at: string, field: string, key: unknown): void {
  if (typeof key !== 'string' || key === '')
    throw new TypeError(`${at}: ${field} takes a non-empty string that names the kernel loop.`);
}

export function chunkOf(
  at: string,
  options: unknown,
): { readonly key: string; readonly units: number } | undefined {
  if (options === undefined) return undefined;
  if (typeof options !== 'object' || options === null)
    throw new TypeError(`${at}: the second argument takes an object, { chunk: { key, units } }.`);
  refuseUnknownFuseKey(at, options);
  const chunk = (options as { chunk?: unknown }).chunk;
  if (chunk === undefined) return undefined;
  if (typeof chunk !== 'object' || chunk === null)
    throw new TypeError(`${at}: chunk takes an object, { key, units }.`);
  refuseUnknownChunkKey(at, chunk);
  const { key, units } = chunk as { key?: unknown; units?: unknown };
  checkKey(at, 'chunk.key', key);
  if (typeof units !== 'number' || !Number.isSafeInteger(units) || units < 1)
    throw new TypeError(`${at}: chunk.units takes a whole number of 1 or more.`);
  return { key: key as string, units };
}
