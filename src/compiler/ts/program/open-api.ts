import { API } from 'typescript/sync';
import { WasmTransport } from 'typescript/wasm';
import type { WasmReactorInstance } from 'typescript/wasm';
import { compilerHost } from './compiler-host.js';
import { diskAccessOf } from './node-disk.js';
import { CompilerNotInitialized } from './not-initialized.js';
import {
  reactorPoisoned,
  reactorRestart,
  runningReactor,
  startReactorFromDisk,
  stopReactor,
  stoppedReactorModule,
} from './wasm-reactor.js';

export interface OpenedApi {
  readonly api: API;
  poisoned(): boolean;
}

const NEVER_POISONED = (): boolean => false;

export function openApi(): OpenedApi {
  const instance = runningReactor();
  if (instance !== undefined) return onReactor(instance);
  if (stoppedReactorModule() !== undefined) {
    throw new CompilerNotInitialized(reactorRestart() === undefined ? 'stopped' : 'restarting');
  }
  if (compilerHost().nativeTransportResolves()) return { api: new API(), poisoned: NEVER_POISONED };
  const started = startReactorFromDisk();
  if (started === undefined) throw new CompilerNotInitialized('not-initialized');
  return onReactor(started);
}

function onReactor(instance: WasmReactorInstance): OpenedApi {
  let transport: WasmTransport;
  try {
    const host = compilerHost();
    const disk = diskAccessOf(host);
    transport = new WasmTransport({
      instance,
      cwd: host.cwd,
      fs: disk?.callbacks,
      useCaseSensitiveFileNames: disk?.useCaseSensitiveFileNames,
    });
  } catch (error) {
    stopReactor();
    throw new CompilerNotInitialized('stopped', error);
  }
  return {
    api: new API({ transport }),
    poisoned: () => reactorPoisoned(transport, instance),
  };
}
