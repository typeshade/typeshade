import { BARRIER_INTRINSICS } from '../../intrinsics.js';

// Why: `workgroupUniformLoad` has a barrier on each side (wgsl.txt:26057), and Tint applies the
// barrier's rule to it (measured). It stays apart from `BARRIER_INTRINSICS`, which the CPU oracle
// reads as a statement to wait at.
export const isWorkgroupUniformCall = (fn: string): boolean =>
  BARRIER_INTRINSICS.has(fn) || fn === 'workgroupUniformLoad';
