// Implements: Rule 8.23
// Implements: Rule 11.21
export { type Componentwise, COMPONENTWISE, BUILTINS, LIBM } from './cpu-runtime/builtin-tables.js';
export {
  type CpuValue,
  type CpuStruct,
  FIELD_IDX,
  fieldIndex,
  isArr,
  type ElemKind,
  isAggregateType,
  isVectorType,
  cloneValue,
  copiedParams,
  inoutReturn,
  zeroOf,
} from './cpu-runtime/values.js';
export {
  numKindOf,
  wrapValue,
  f32ToU32Sat,
  f32ToI32Sat,
  convertComponent,
  convertComponents,
  elemKindOf,
} from './cpu-runtime/convert.js';
export { TYPED_BIT_BUILTINS, bitBuiltin } from './cpu-runtime/bit-builtins.js';
export { atomicStep, intDiv, intRem, scalarBin, wrapInt, type NumKind } from './scalar-arith.js';
export { ORACLE_BUILTIN_NAMES, ORACLE_GPU_STUB_NAMES } from './cpu-runtime/oracle-names.js';
export { GPU_STUBS } from './cpu-runtime/gpu-stubs.js';
export {
  matVecShaped,
  vecMatShaped,
  matMulShaped,
  matVec,
  matMul,
  matColumn,
  setMatColumn,
  matTransposeShaped,
} from './cpu-runtime/matrix.js';
export {
  applyBin,
  comparesAsF32,
  compareValues,
  selectComponents,
} from './cpu-runtime/operators.js';
