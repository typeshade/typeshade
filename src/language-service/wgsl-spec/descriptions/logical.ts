import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_LOGICAL: WgslSpecFunctions = {
  all: [
    { signature: 'fn all(e: vecN<bool>) -> bool', parameterization: '', description: 'Returns true if each component of `e` is true.' },
    { signature: 'fn all(e: bool) -> bool', parameterization: '', description: 'Returns `e`.' },
  ],
  any: [
    { signature: 'fn any(e: vecN<bool>) -> bool', parameterization: '', description: 'Returns true if any component of `e` is true.' },
    { signature: 'fn any(e: bool) -> bool', parameterization: '', description: 'Returns `e`.' },
  ],
  select: [
    { signature: 'fn select(f: T, t: T, cond: bool) -> T', parameterization: '`T` is scalar or vector', description: 'Returns `t` when `cond` is true, and `f` otherwise.' },
    { signature: 'fn select(f: vecN<T>, t: vecN<T>, cond: vecN<bool>) -> vecN<T>', parameterization: '`T` is scalar', description: 'Component-wise selection. Result component `i` is evaluated as `select(f[i], t[i], cond[i])`.' },
  ],
};
