import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_ARRAY: WgslSpecFunctions = {
  arrayLength: [
    { signature: 'fn arrayLength(p: ptr<AS, array<E>, AM>) -> u32', parameterization: '`E` is an element type for a runtime-sized array.\n`AS` is one of storage, uniform, or workgroup.\naccess mode `AM` is read or read_write and must be valid for `AS`.\n\nNote: `AS` can only be uniform or workgroup when `p` is derived from the result of a [bufferView](https://gpuweb.github.io/gpuweb/wgsl/#bufferview-builtin) or [bufferArrayView](https://gpuweb.github.io/gpuweb/wgsl/#bufferarrayview-builtin) built-in function.', description: 'Returns NRuntime, the number of elements in the runtime-sized array.\n\nSee [§ buffer-binding-determines-runtime-sized-array-element-count](https://gpuweb.github.io/gpuweb/wgsl/#buffer-binding-determines-runtime-sized-array-element-count)\n\nWhen `p` is derived from a [bufferView](https://gpuweb.github.io/gpuweb/wgsl/#bufferview-builtin) or [bufferArrayView](https://gpuweb.github.io/gpuweb/wgsl/#bufferarrayview-builtin) built-in function, NRuntime is based on the size of the buffer as determined by the analysis in [§ buffer-view-builtin-functions](https://gpuweb.github.io/gpuweb/wgsl/#buffer-view-builtin-functions).' },
  ],
};
