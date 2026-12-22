import type { FileSystemCallbacks } from 'typescript/fs';
import { API } from 'typescript/sync';
import { WasmTransport } from 'typescript/wasm';
import { compilerHost } from './compiler-host.js';
import { diskAccessOf } from './node-disk.js';
import { ownReactor } from './own-reactor.js';

export function withFileSystemApi<T>(
  cwd: string,
  fs: FileSystemCallbacks,
  use: (api: API) => T,
): T {
  const instance = ownReactor();
  if (instance === undefined) return usingApi(new API({ cwd, fs }), use);
  const transport = new WasmTransport({
    instance,
    cwd,
    fs,
    useCaseSensitiveFileNames: diskAccessOf(compilerHost())?.useCaseSensitiveFileNames,
  });
  try {
    return usingApi(new API({ transport }), use);
  } finally {
    transport.close();
  }
}

function usingApi<T>(api: API, use: (api: API) => T): T {
  try {
    return use(api);
  } finally {
    api.close();
  }
}
