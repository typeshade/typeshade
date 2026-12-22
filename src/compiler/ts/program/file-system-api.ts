import type { FileSystemCallbacks } from 'typescript/fs';
import { API } from 'typescript/sync';
import { WasmTransport } from 'typescript/wasm';
import type { WasmReactorInstance } from 'typescript/wasm';
import { compilerHost } from './compiler-host.js';
import { CompilerNotInitialized } from './not-initialized.js';
import { reactorModule, separateReactor, startReactorFromDisk } from './wasm-reactor.js';

export function withFileSystemApi<T>(
  cwd: string,
  fs: FileSystemCallbacks,
  use: (api: API) => T,
): T {
  const api = fileSystemApi(cwd, fs);
  try {
    return use(api);
  } finally {
    api.close();
  }
}

function fileSystemApi(cwd: string, fs: FileSystemCallbacks): API {
  const instance = reactorOfItsOwn();
  if (instance === undefined) return new API({ cwd, fs });
  return new API({ transport: new WasmTransport({ instance, cwd, fs }) });
}

function reactorOfItsOwn(): WasmReactorInstance | undefined {
  let module = reactorModule();
  if (module === undefined) {
    if (compilerHost().nativeTransportResolves()) return undefined;
    if (startReactorFromDisk() === undefined) throw new CompilerNotInitialized('not-initialized');
    module = reactorModule();
  }
  if (module === undefined) throw new CompilerNotInitialized('not-initialized');
  try {
    return separateReactor(module);
  } catch (error) {
    throw new CompilerNotInitialized('stopped', error);
  }
}
