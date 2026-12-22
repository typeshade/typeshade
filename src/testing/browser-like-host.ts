import { compilerHost, type CompilerHost } from '../compiler/ts/program/compiler-host.js';

export function browserLikeHost(where: 'worker' | 'main thread' = 'worker'): CompilerHost {
  const real = compilerHost();
  return {
    cwd: undefined,
    syncWasmStart: where === 'worker',
    nativeTransportResolves: () => false,
    wasmOnDisk: () => undefined,
    diskFileSystem: () => undefined,
    nodeModule: (id) => real.nodeModule(id),
  };
}
