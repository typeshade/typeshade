import type { WgslSpecFunctions } from '../types.js';

export const WGSL_SPEC_QUAD: WgslSpecFunctions = {
  quadBroadcast: [
    { signature: 'fn quadBroadcast(e : T, id : I) -> T', parameterization: '', description: 'Returns the value of `e` from the invocation whose quad invocation ID matches `id` in the quad to all active invocations in the quad.\n\n`id` must be a const-expression in the range [0, 4).\n\nAn indeterminate value is returned if `id` does not select an active invocation.\n\nNote: Unlike [subgroupBroadcast](https://gpuweb.github.io/gpuweb/wgsl/#subgroupbroadcast-builtin), there is currently no non-constant alternative.' },
  ],
  quadSwapDiagonal: [
    { signature: 'fn quadSwapDiagonal(e : T) -> T', parameterization: '', description: 'Returns the value of `e` from the invocation in the quad with the opposite coordinates. That is:\n* IDs 0 and 3 swap.\n* IDs 1 and 2 swap.' },
  ],
  quadSwapX: [
    { signature: 'fn quadSwapX(e : T) -> T', parameterization: '', description: 'Returns the value of `e` from invocation in the quad sharing the same X dimension. That is:\n* IDs 0 and 1 swap.\n* IDs 2 and 3 swap.' },
  ],
  quadSwapY: [
    { signature: 'fn quadSwapY(e : T) -> T', parameterization: '', description: 'Returns the value of `e` from invocation in the quad sharing the same Y dimension. That is:\n* IDs 0 and 2 swap.\n* IDs 1 and 3 swap.' },
  ],
};
