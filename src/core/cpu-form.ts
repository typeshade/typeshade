import type { CodegenRuntime } from './cpu-codegen-runtime.js';

export interface CpuFormModule {
  readonly default: (runtime: CodegenRuntime) => Readonly<Record<string, unknown>>;
}

export function cpuForm(
  runtime: CodegenRuntime,
  load: () => Promise<CpuFormModule>,
): () => Promise<void> {
  let loaded: Promise<void> | undefined;
  return () =>
    (loaded ??= load()
      .then((m) => {
        Object.assign(runtime.F, m.default(runtime));
      })
      .catch((err: unknown) => {
        loaded = undefined;
        throw err;
      }));
}
