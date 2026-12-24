import type { Fp64Passes } from '../emit/lower.js';
import { fp64Lower, hoistGuardFetch } from './fp64-lower.js';

export const FP64_PASSES: Fp64Passes = {
  lower: fp64Lower,
  hoistGuard: hoistGuardFetch,
};
