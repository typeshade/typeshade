import type { CpuValue } from '../cpu-runtime.js';

export type Signal =
  | { kind: 'normal' }
  | { kind: 'return'; value: CpuValue | undefined }
  | { kind: 'break' }
  | { kind: 'continue' }
  | { kind: 'discard' };
export const NORMAL: Signal = { kind: 'normal' };
