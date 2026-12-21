import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_ATOMIC: WgslSpecFunctions = {
  atomicAdd: [
    { signature: 'fn atomicAdd(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T) -> T', parameterization: '', description: 'Atomically performs an addition operation on the atomic object pointed to by `atomic_ptr` with the value `v`, and returns the original value stored in the atomic object before the operation.' },
  ],
  atomicAnd: [
    { signature: 'fn atomicAnd(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T) -> T', parameterization: '', description: 'Atomically performs a bitwise AND operation on the atomic object pointed to by `atomic_ptr` with the value `v`, and returns the original value stored in the atomic object before the operation.' },
  ],
  atomicCompareExchangeWeak: [
    { signature: 'fn atomicCompareExchangeWeak(atomic_ptr: ptr<AS, atomic<T>, read_write>, cmp: T, v: T) -> __atomic_compare_exchange_result<T>', parameterization: '', description: 'Note: A value cannot be explicitly declared with the type `__atomic_compare_exchange_result`, but a value may infer the type.\n\nPerforms the following steps atomically:\n\n1. Load the original value pointed to by `atomic_ptr`.\n2. Compare the original value to the value `cmp` using an equality operation.\n3. Store the value `v` `only if` the result of the equality comparison was `true`.\n\nReturns a two member structure, where the first member, `old_value`, is the original value of the atomic object before the operation and the second member, `exchanged`, is whether or not the comparison succeeded.' },
  ],
  atomicExchange: [
    { signature: 'fn atomicExchange(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T) -> T', parameterization: '', description: 'Atomically stores the value `v` in the atomic object pointed to by `atomic_ptr` and returns the original value stored in the atomic object before the operation.' },
  ],
  atomicLoad: [
    { signature: 'fn atomicLoad(atomic_ptr: ptr<AS, atomic<T>, read_write>) -> T', parameterization: '', description: 'Returns the atomically loaded the value pointed to by `atomic_ptr`. It does not modify the object.' },
  ],
  atomicMax: [
    { signature: 'fn atomicMax(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T) -> T', parameterization: '', description: 'Atomically performs a maximum operation on the atomic object pointed to by `atomic_ptr` with the value `v`, and returns the original value stored in the atomic object before the operation.' },
  ],
  atomicMin: [
    { signature: 'fn atomicMin(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T) -> T', parameterization: '', description: 'Atomically performs a minimum operation on the atomic object pointed to by `atomic_ptr` with the value `v`, and returns the original value stored in the atomic object before the operation.' },
  ],
  atomicOr: [
    { signature: 'fn atomicOr(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T) -> T', parameterization: '', description: 'Atomically performs a bitwise OR operation on the atomic object pointed to by `atomic_ptr` with the value `v`, and returns the original value stored in the atomic object before the operation.' },
  ],
  atomicStore: [
    { signature: 'fn atomicStore(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T)', parameterization: '', description: 'Atomically stores the value `v` in the atomic object pointed to by `atomic_ptr`.' },
  ],
  atomicStoreMax: [
    { signature: 'fn atomicStoreMax(atomic_ptr: ptr<storage, atomic<vec2<u32>>, read_write>, v: vec2<u32>)', parameterization: '', description: 'Atomically performs a 64-bit unsigned integer maximum operation on the atomic object pointed to by `atomic_ptr` with the value `v`.\n\nPerforms the following steps atomically:' },
  ],
  atomicStoreMin: [
    { signature: 'fn atomicStoreMin(atomic_ptr: ptr<storage, atomic<vec2<u32>>, read_write>, v: vec2<u32>)', parameterization: '', description: 'Atomically performs a 64-bit unsigned integer minimum operation on the atomic object pointed to by `atomic_ptr` with the value `v`.\n\nPerforms the following steps atomically:' },
  ],
  atomicSub: [
    { signature: 'fn atomicSub(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T) -> T', parameterization: '', description: 'Atomically performs a subtraction operation on the atomic object pointed to by `atomic_ptr` with the value `v`, and returns the original value stored in the atomic object before the operation.' },
  ],
  atomicXor: [
    { signature: 'fn atomicXor(atomic_ptr: ptr<AS, atomic<T>, read_write>, v: T) -> T', parameterization: '', description: 'Atomically performs a bitwise XOR operation on the atomic object pointed to by `atomic_ptr` with the value `v`, and returns the original value stored in the atomic object before the operation.' },
  ],
};
