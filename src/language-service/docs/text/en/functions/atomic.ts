import type { DocTexts } from '../../types.js';

export const ATOMIC_TEXTS: DocTexts = {
  atomicCompareExchangeWeak:
    'Stores `value` into `location` only when `location` holds `compare`, as one indivisible step, but the store can fail even then. Answers a struct: `old_value` is what `location` held before the call and `exchanged` says whether the store happened, so read `exchanged`. WGSL gives that struct no writable name, so bind the result with `const` and read its fields.',
  atomicLoad:
    'Reads the value of `location`, an `atomic<u32>` or `atomic<i32>` in a workgroup variable or a read-write storage binding (`atomicLoad(bins[i])`). Compiles to `atomicLoad(&bins[i])` on WGSL; its GLSL lowering is not supported yet (Rule 10.5), so a module using it emits WGSL alone. The CPU oracle runs invocations in order and reads the location.',
  atomicStore:
    'Writes `value` to `location`, an atomic in a workgroup variable or a read-write storage binding (`atomicStore(bins[i], 0)`); returns nothing. Compiles to `atomicStore(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicStoreMax:
    'Stores the larger of the `atomic<vec2u>` `location` and `value` (`atomicStoreMax(vis[i], vec2u(low, high))`), comparing `(y << 32) | x` as an unsigned 64-bit number; returns nothing. The result does not depend on the order of the invocations. Compiles to `atomicStoreMax(&vis[i], v)` under `enable atomic_vec2u_min_max;`, which the type turns on; where the WebGPU device lacks the `atomic-vec2u-min-max` feature, and on WebGL2, a `@compute` entry runs through added passes with the same result, and a `@fragment` entry is not supported yet (change 0194).',
  atomicStoreMin:
    'Stores the smaller of the `atomic<vec2u>` `location` and `value` (`atomicStoreMin(vis[i], vec2u(low, high))`), comparing `(y << 32) | x` as an unsigned 64-bit number; returns nothing. The result does not depend on the order of the invocations. Compiles to `atomicStoreMin(&vis[i], v)` under `enable atomic_vec2u_min_max;`, which the type turns on; where the WebGPU device lacks the `atomic-vec2u-min-max` feature, and on WebGL2, a `@compute` entry runs through added passes with the same result, and a `@fragment` entry is not supported yet (change 0194).',
  atomicAdd:
    'Adds `value` to `location` as one indivisible step and returns the value it held before (`atomicAdd(bins[i], 1)`). Wraps at 32 bits. Compiles to `atomicAdd(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicSub:
    'Subtracts `value` from `location` as one indivisible step and returns the value `location` held before. Wraps at 32 bits. Compiles to `atomicSub(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicMin:
    'Stores the smaller of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicMin(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicMax:
    'Stores the larger of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicMax(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicAnd:
    'Stores the bitwise AND of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicAnd(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicOr:
    'Stores the bitwise OR of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicOr(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicXor:
    'Stores the bitwise XOR of `location` and `value` as one indivisible step and returns the value `location` held before. Compiles to `atomicXor(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
  atomicExchange:
    'Stores `value` in `location` as one indivisible step and returns the value `location` held before. Compiles to `atomicExchange(&bins[i], v)` on WGSL; the GLSL lowering in a render entry is not supported yet (Rule 10.5), and a `@compute` entry that reaches no texture runs on WebGL2 as its pass program (Rule 8.24, Rule 11.8).',
};
