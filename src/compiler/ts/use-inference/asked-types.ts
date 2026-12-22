import type { ShaderType } from '../../../core/ir/types.js';

function askedTypes(
  map: ReadonlyMap<object, ReadonlyMap<string, ShaderType>>,
  key: object,
): ReadonlySet<string> {
  const types = map.get(key);
  if (types === undefined || (types.size === 1 && types.has('f32'))) return new Set();
  return new Set(types.keys());
}

export function sameAsked(
  a: ReadonlyMap<object, ReadonlyMap<string, ShaderType>>,
  b: ReadonlyMap<object, ReadonlyMap<string, ShaderType>>,
): boolean {
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const x = askedTypes(a, key);
    const y = askedTypes(b, key);
    if (x.size !== y.size || [...x].some((k) => !y.has(k))) return false;
  }
  return true;
}
