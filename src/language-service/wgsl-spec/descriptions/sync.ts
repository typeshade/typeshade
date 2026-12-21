import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_SYNC: WgslSpecFunctions = {
  storageBarrier: [
    { signature: 'fn storageBarrier()', parameterization: '', description: 'Executes a control barrier synchronization function that affects memory and atomic operations in the storage address space.' },
  ],
  textureBarrier: [
    { signature: 'fn textureBarrier()', parameterization: '', description: 'Executes a control barrier synchronization function that affects memory operations in the handle address space.' },
  ],
  workgroupBarrier: [
    { signature: 'fn workgroupBarrier()', parameterization: '', description: 'Executes a control barrier synchronization function that affects memory and atomic operations in the workgroup address space.' },
  ],
  workgroupUniformLoad: [
    { signature: 'fn workgroupUniformLoad(p : ptr<workgroup, T>) -> T', parameterization: '`T` is a concrete constructible type.', description: 'Returns the value pointed to by `p` to all invocations in the workgroup. The return value is uniform. `p` must be a uniform value.\n\nExecutes a control barrier synchronization function that affects memory and atomic operations in the workgroup address space.' },
    { signature: 'fn workgroupUniformLoad(p : ptr<workgroup, atomic<T>, read_write>) -> T', parameterization: '', description: 'Atomically loads the value pointed to by `p` and returns it to all invocations in the workgroup. The return value is uniform. `p` must be a uniform value.\n\nExecutes a control barrier synchronization function that affects memory and atomic operations in the workgroup address space.' },
  ],
};
