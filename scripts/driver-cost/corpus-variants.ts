import { DEFAULT_VARIANT, NO_FINAL_PASS, type Emit } from './types.js';
import type { ModuleDecl } from '../../src/index.js';

export type Load = <T>(path: string) => Promise<T>;

export interface Emitter {
  readonly variants: readonly string[];
  readonly load: Load;
  readonly defaultWgsl: (module: ModuleDecl) => string;
  readonly all: (module: ModuleDecl, shape: (wgsl: string) => Emit) => Record<string, Emit>;
}

export async function emitVariants(load: Load, passes: boolean): Promise<Emitter> {
  const api = await load<typeof import('../../src/index.js')>('src/index.ts');
  const emitters = new Map<string, (module: ModuleDecl) => string>([
    [DEFAULT_VARIANT, (m) => api.emitModule(m)],
  ]);
  if (passes) {
    const opt = await load<typeof import('../../src/core/passes/opt/optimize.js')>(
      'src/core/passes/opt/optimize.ts',
    );
    const wgsl = await load<typeof import('../../src/core/backends/wgsl.js')>(
      'src/core/backends/wgsl.ts',
    );
    const emit = await load<typeof import('../../src/core/emit.js')>('src/core/emit.ts');
    const without = (dropped: readonly string[]) => (m: ModuleDecl) =>
      emit.emitModule(m, {
        ...wgsl.wgslBackend,
        optimize: (lowered) =>
          opt.fixpoint(
            lowered,
            opt.DEFAULT_PASSES.filter((p) => !dropped.includes(p.name)),
          ),
      });
    emitters.set('all passes', without([]));
    for (const pass of opt.DEFAULT_PASSES)
      emitters.set(`without ${pass.name}`, without([pass.name]));
    emitters.set(NO_FINAL_PASS, (m) =>
      emit.emitModule(m, { ...wgsl.wgslBackend, optimize: (lowered) => lowered }),
    );
  }
  return {
    variants: [...emitters.keys()],
    load,
    defaultWgsl: (module) => api.emitModule(module),
    all: (module, shape) =>
      Object.fromEntries(
        [...emitters].map(([name, emit]): [string, Emit] => {
          try {
            return [name, shape(emit(module))];
          } catch (e) {
            return [name, { error: `not emitted: ${String(e).slice(0, 300)}` }];
          }
        }),
      ),
  };
}
