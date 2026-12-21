import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_SUBGROUP: WgslSpecFunctions = {
  subgroupAdd: [
    { signature: 'fn subgroupAdd(e : T) -> T', parameterization: '', description: 'Reduction operation.\n\nReturns the sum of `e` among all active invocations in the subgroup.' },
  ],
  subgroupAll: [
    { signature: 'fn subgroupAll(e : bool) -> bool', parameterization: '', description: 'Returns `true` if `e` is `true` for all active invocations in the subgroup.' },
  ],
  subgroupAnd: [
    { signature: 'fn subgroupAnd(e : T) -> T', parameterization: '', description: 'Reduction operation.\n\nReturns the bitwise and (`&`) of `e` among all active invocations in the subgroup.' },
  ],
  subgroupAny: [
    { signature: 'fn subgroupAny(e : bool) -> bool', parameterization: '', description: 'Returns `true` if `e` is `true` for any active invocations in the subgroup.' },
  ],
  subgroupBallot: [
    { signature: 'fn subgroupBallot(pred : bool) -> vec4<u32>', parameterization: '', description: 'Returns a bitmask of the active invocations in the subgroup for whom `pred` is `true`.\n\nThe x component of the return value contains invocations 0 through 31.\nThe y component of the return value contains invocations 32 through 63.\nThe z component of the return value contains invocations 64 through 95.\nThe w component of the return value contains invocations 96 through 127.\n\nWithin each component, the IDs are in ascending order by bit position (e.g. ID 32 is at bit position 0 in the y component).' },
  ],
  subgroupBroadcast: [
    { signature: 'fn subgroupBroadcast(e : T, id : I) -> T', parameterization: '', description: 'Returns the value of `e` from the invocation whose subgroup invocation ID matches `id` in the subgroup to all active invocations in the subgroup.\n\n`id` must be a const-expression in the range [0, 128).\n\nIt is a dynamic error if `id` does not select an active invocation.\n\nNote: If a non-constant version of `id` is required, use [subgroupShuffle](https://gpuweb.github.io/gpuweb/wgsl/#subgroupshuffle-builtin) instead.' },
  ],
  subgroupBroadcastFirst: [
    { signature: 'fn subgroupBroadcastFirst(e : T) -> T', parameterization: '', description: 'Returns the value of `e` from the invocation that has the lowest subgroup invocation ID among active invocations in the subgroup to all active invocations in the subgroup.' },
  ],
  subgroupElect: [
    { signature: 'fn subgroupElect() -> bool', parameterization: '', description: 'Returns `true` if the current invocation has the lowest subgroup invocation ID among active invocations in the subgroup.' },
  ],
  subgroupExclusiveAdd: [
    { signature: 'fn subgroupExclusiveAdd(e : T) -> T', parameterization: '', description: 'Exclusive prefix scan operation.\n\nReturns the sum of `e` among all active invocations in the subgroup whose subgroup invocation IDs are less than the current invocation\'s id.\n\nThe value returned for the invocation with the lowest id among active invocations is `T(0)`.' },
  ],
  subgroupExclusiveMul: [
    { signature: 'fn subgroupExclusiveMul(e : T) -> T', parameterization: '', description: 'Exclusive prefix scan operation.\n\nReturns the product of `e` among all active invocations in the subgroup whose subgroup invocation IDs are less than the current invocation\'s id.\n\nThe value returned for the invocation with the lowest id among active invocations is `T(1)`.' },
  ],
  subgroupInclusiveAdd: [
    { signature: 'fn subgroupInclusiveAdd(e : T) -> T', parameterization: '', description: 'Inclusive prefix scan operation.\n\nReturns the sum of `e` among all active invocations in the subgroup whose subgroup invocation IDs are less than or equal to the current invocation\'s id.\n\nNote: equivalent to `subgroupExclusiveAdd(x) + x`.' },
  ],
  subgroupInclusiveMul: [
    { signature: 'fn subgroupInclusiveMul(e : T) -> T', parameterization: '', description: 'Inclusive prefix scan operation.\n\nReturns the product of `e` among all active invocations in the subgroup whose subgroup invocation IDs are less than or equal to the current invocation\'s id.\n\nNote: equivalent to `subgroupExclusiveMul(x) * x`.' },
  ],
  subgroupMax: [
    { signature: 'fn subgroupMax(e : T) -> T', parameterization: '', description: 'Reduction operation.\n\nReturns the maximum value of `e` among all active invocations in the subgroup.' },
  ],
  subgroupMin: [
    { signature: 'fn subgroupMin(e : T) -> T', parameterization: '', description: 'Reduction operation.\n\nReturns the minimum value of `e` among all active invocations in the subgroup.' },
  ],
  subgroupMul: [
    { signature: 'fn subgroupMul(e : T) -> T', parameterization: '', description: 'Reduction operation.\n\nReturns the product of `e` among all active invocations in the subgroup.' },
  ],
  subgroupOr: [
    { signature: 'fn subgroupOr(e : T) -> T', parameterization: '', description: 'Reduction operation.\n\nReturns the bitwise or (`|`) of `e` among all active invocations in the subgroup.' },
  ],
  subgroupShuffle: [
    { signature: 'fn subgroupShuffle(e : T, id : I) -> T', parameterization: '', description: 'Returns `e` from the invocation whose subgroup invocation ID matches `id`.\n\nIf `id` is outside the range [0, 128), then:\n* It is a shader-creation error if `id` is a const-expression.\n* It is a pipeline-creation error if `id` is an override-expression.\n\nAn indeterminate value is returned if `id` does not select an active invocation.' },
  ],
  subgroupShuffleDown: [
    { signature: 'fn subgroupShuffleDown(e : T, delta : u32) -> T', parameterization: '', description: 'Returns `e` from the invocation whose subgroup invocation ID matches `subgroup_invocation_id + delta` for the current invocation.\n\nIf `delta` is greater than 127, then:\n* It is a shader-creation error if `delta` is a const-expression.\n* It is a pipeline-creation error if `delta` is an override-expression.\n\nA subgroup_uniformity diagnostic is triggered if `delta` is not a uniform value. An indeterminate value is returned if `subgroup_invocation_id + delta` does not select an active invocation or if `delta` is a not a uniform value within the subgroup.' },
  ],
  subgroupShuffleUp: [
    { signature: 'fn subgroupShuffleUp(e : T, delta : u32) -> T', parameterization: '', description: 'Returns `e` from the invocation whose subgroup invocation ID matches `subgroup_invocation_id - delta` for the current invocation.\n\nIf `delta` is greater than 127, then:\n* It is a shader-creation error if `delta` is a const-expression.\n* It is a pipeline-creation error if `delta` is an override-expression.\n\nA subgroup_uniformity diagnostic is triggered if `delta` is not a uniform value. An indeterminate value is returned if `subgroup_invocation_id - delta` does not select an active invocation or if `delta` is not a uniform value within the subgroup.' },
  ],
  subgroupShuffleXor: [
    { signature: 'fn subgroupShuffleXor(e : T, mask : u32) -> T', parameterization: '', description: 'Returns `e` from the invocation whose subgroup invocation ID matches `subgroup_invocation_id ^ mask` for the current invocation.\n\nIf `mask` is greater than 127, then:\n* It is a shader-creation error if `mask` is a const-expression.\n* It is a pipeline-creation error if `mask` is an override-expression.\n\nA subgroup_uniformity diagnostic is triggered if `mask` is not a uniform value. An indeterminate value is returned if `mask` does not select an active invocation or if `mask` is not a uniform value within the subgroup.' },
  ],
  subgroupXor: [
    { signature: 'fn subgroupXor(e : T) -> T', parameterization: '', description: 'Reduction operation.\n\nReturns the bitwise xor (`^`) of `e` among all active invocations in the subgroup.' },
  ],
};
