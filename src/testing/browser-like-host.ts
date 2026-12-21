import { compilerHost, type CompilerHost } from '../compiler/ts/program/compiler-host.js';

export function browserLikeHost(): CompilerHost {
  const real = compilerHost();
  return {
    cwd: undefined,
    nativeTransportResolves: () => false,
    wasmOnDisk: () => undefined,
    nodeModule: (id) => real.nodeModule(id),
  };
}
