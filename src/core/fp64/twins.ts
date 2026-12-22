export const F64_BUILTINS: ReadonlySet<string> = new Set([
  'abs',
  'acos',
  'acosh',
  'asin',
  'asinh',
  'atan',
  'atan2',
  'atanh',
  'cbrt',
  'ceil',
  'clamp',
  'cos',
  'cosh',
  'degrees',
  'exp',
  'exp2',
  'expm1',
  'floor',
  'fma',
  'fract',
  'inverseSqrt',
  'ldexp',
  'log',
  'log10',
  'log1p',
  'log2',
  'max',
  'min',
  'mix',
  'mod',
  'pow',
  'radians',
  'round',
  'saturate',
  'sign',
  'sin',
  'sinh',
  'smoothstep',
  'sqrt',
  'step',
  'tan',
  'tanh',
  'trunc',
]);

export const F64_VECTOR_BUILTINS: ReadonlySet<string> = new Set([
  'cross',
  'distance',
  'dot',
  'faceForward',
  'length',
  'normalize',
  'reflect',
  'refract',
]);

export const F64_DERIVATIVES: ReadonlySet<string> = new Set(
  ['', 'Coarse', 'Fine'].flatMap((accuracy) => [
    `dpdx${accuracy}`,
    `dpdy${accuracy}`,
    `fwidth${accuracy}`,
  ]),
);

export const DOUBLE_ONLY_MATH: Readonly<Record<string, string>> = {
  f64Cbrt: 'cbrt',
  f64Expm1: 'expm1',
  f64Log10: 'log10',
  f64Log1p: 'log1p',
};

export const F64_VEC_REDUCTIONS: readonly string[] = ['dot', 'length', 'distance'];
export const F64_SCALAR_TWINS: readonly string[] = [...F64_BUILTINS, 'length', 'distance'].sort();
export const F64_VEC_TWINS: readonly string[] = [...F64_BUILTINS, ...F64_VECTOR_BUILTINS].sort();
export const F64_VEC_TWIN_KIND: Readonly<Record<string, 'unary' | 'binary' | 'mix'>> = {
  abs: 'unary',
  floor: 'unary',
  fract: 'unary',
  round: 'unary',
  normalize: 'unary',
  sin: 'unary',
  cos: 'unary',
  min: 'binary',
  max: 'binary',
  mix: 'mix',
};
