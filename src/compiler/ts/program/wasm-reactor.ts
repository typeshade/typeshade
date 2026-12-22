import { instantiateWasm, instantiateWasmSync, WasmTransport } from 'typescript/wasm';
import type { WasmReactorInstance, WebAssembly as ReactorWasm } from 'typescript/wasm';
import { compilerHost } from './compiler-host.js';
import { CompilerNotInitialized } from './not-initialized.js';
import { wasmVersionMismatch } from './wasm-version.js';

export type WasmModule = ReactorWasm.Module;

interface Running {
  readonly module: WasmModule;
  readonly instance: WasmReactorInstance;
  readonly fromDisk: boolean;
}

const QUIET = { stdout: (): void => undefined, stderr: (): void => undefined };
const PROBE = 'typeshade.reactor-probe';

interface WasmGlobal {
  readonly Module: new (bytes: Uint8Array) => WasmModule;
}

const wasmGlobal = (): WasmGlobal =>
  (globalThis as unknown as { readonly WebAssembly: WasmGlobal }).WebAssembly;

let running: Running | undefined;
let stopped: WasmModule | undefined;
let restarting: Promise<void> | undefined;

export function runningReactor(): WasmReactorInstance | undefined {
  return running?.instance;
}

export function stoppedReactorModule(): WasmModule | undefined {
  return stopped;
}

export function runningReactorFromDisk(): boolean {
  return running?.fromDisk === true;
}

export function useReactor(
  module: WasmModule,
  instance: WasmReactorInstance,
  fromDisk = false,
): void {
  new WasmTransport({ instance }).close();
  running = { module, instance, fromDisk };
  stopped = undefined;
}

export async function startReactor(module: WasmModule): Promise<void> {
  useReactor(module, await instantiateWasm(module, QUIET));
}

export function startReactorFromDisk(): WasmReactorInstance | undefined {
  const found = compilerHost().wasmOnDisk();
  if (found === undefined) return undefined;
  if ('missing' in found) throw new CompilerNotInitialized('no-build', found.missing);
  const mismatch = wasmVersionMismatch(found);
  if (mismatch !== undefined) throw new CompilerNotInitialized('no-build', mismatch);
  try {
    const module = new (wasmGlobal().Module)(found.bytes);
    useReactor(module, instantiateWasmSync(module, QUIET), true);
  } catch (error) {
    throw new CompilerNotInitialized('no-build', error);
  }
  return running?.instance;
}

export function reactorModule(): WasmModule | undefined {
  return running?.module ?? stopped;
}

export function separateReactor(module: WasmModule): WasmReactorInstance {
  return instantiateWasmSync(module, QUIET);
}

export function stopReactor(): void {
  if (running === undefined) return;
  stopped = running.module;
  running = undefined;
}

export type Restart = 'restarted' | 'restarting' | 'stopped';

export function restartReactor(): Restart {
  const module = running?.module;
  const fromDisk = running?.fromDisk === true;
  stopReactor();
  if (module === undefined) return 'stopped';
  if (compilerHost().syncWasmStart) {
    try {
      useReactor(module, instantiateWasmSync(module, QUIET), fromDisk);
      return 'restarted';
    } catch {
      return 'stopped';
    }
  }
  const settle = (): void => {
    restarting = undefined;
  };
  restarting = startReactor(module).then(settle, settle);
  return 'restarting';
}

export function reactorRestart(): Promise<void> | undefined {
  return restarting;
}

export function forgetReactor(): void {
  running = undefined;
  stopped = undefined;
  restarting = undefined;
}

export function reactorPoisoned(transport: WasmTransport, instance: WasmReactorInstance): boolean {
  try {
    transport.registerCallback(PROBE, () => '');
    transport.unregisterCallback(PROBE);
    return false;
  } catch {
    try {
      new WasmTransport({ instance }).close();
      return false;
    } catch {
      return true;
    }
  }
}
