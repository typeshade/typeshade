import { logicalTypeKey as typeKey } from '../optional.js';
import { SCALAR_AND_VEC_MAP } from './scalar-names.js';

const LANE_SUFFIX: Readonly<Record<string, string>> = {
  f32: 'f',
  i32: 'i',
  u32: 'u',
  f64: 'f64',
};

const keyOfName = (name: string): string | undefined => {
  const t = SCALAR_AND_VEC_MAP[name];
  return t === undefined ? undefined : typeKey(t);
};

export function libraryFieldType(name: string, argKeys: readonly string[]): string | undefined {
  if (argKeys.length === 0) return keyOfName(name);
  if (argKeys.length !== 1) return undefined;
  const lane = Object.keys(LANE_SUFFIX).find((l) => keyOfName(l) === argKeys[0]);
  if (lane === undefined) return undefined;
  if (/^vec[234]$/.test(name)) return keyOfName(`${name}${LANE_SUFFIX[lane]}`);
  if (lane === 'f32' && /^mat[234](x[234])?$/.test(name)) return keyOfName(name);
  return undefined;
}
