import type { CpuValue } from '../cpu-runtime.js';

/** What the generated module hands the call: the CPU tier's functions and the runtime they
 *  close over. */
export interface GeneratedCpu {
  /** A generated closure for constants; no dynamic compiler is involved (0084). */
  readonly specialize?: (values: Readonly<Record<string, number | boolean>>) => GeneratedCpu;
  readonly F: Record<string, (...a: CpuValue[]) => CpuValue>;
  readonly $: {
    bindings: Record<string, CpuValue>;
    vars: Record<string, CpuValue>;
    /** The invocation a `console.*` event of the CPU tier carries (surface §66). */
    invocation?: readonly number[] | undefined;
  };
}
