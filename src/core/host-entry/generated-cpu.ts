import type { CpuValue } from '../cpu-runtime.js';

export interface GeneratedCpu {
  readonly specialize?: (values: Readonly<Record<string, number | boolean>>) => GeneratedCpu;
  readonly load?: () => Promise<void>;
  readonly F: Record<string, (...a: CpuValue[]) => CpuValue>;
  readonly $: {
    bindings: Record<string, CpuValue>;
    vars: Record<string, CpuValue>;
    invocation?: readonly number[] | undefined;
  };
}
