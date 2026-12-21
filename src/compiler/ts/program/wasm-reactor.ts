import { instantiateWasm, instantiateWasmSync, WasmTransport } from 'typescript/wasm';
import type { WasmReactorInstance, WebAssembly as ReactorWasm } from 'typescript/wasm';
import { compilerHost } from './compiler-host.js';
import { CompilerNotInitialized } from './not-initialized.js';
import { wasmVersionMismatch } from './wasm-version.js';

export type WasmModule = ReactorWasm.Module;

interface Running {
  readonly module: WasmModule;
  readonly instance: WasmReactorInstance;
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

export function runningReactor(): WasmReactorInstance | undefined {
  return running?.instance;
}

export function stoppedReactorModule(): WasmModule | undefined {
  return stopped;
}

export function useReactor(module: WasmModule, instance: WasmReactorInstance): void {
  new WasmTransport({ instance }).close();
  running = { module, instance };
  stopped = undefined;
}

export async function startReactor(module: WasmModule): Promise<void> {
  useReactor(module, await instantiateWasm(module, QUIET));
}

export function startReactorFromDisk(): WasmReactorInstance | undefined {
  const found = compilerHost().wasmOnDisk();
  if (found === undefined) return undefined;
  const mismatch = wasmVersionMismatch(found);
  if (mismatch !== undefined) throw new CompilerNotInitialized('not-initialized', mismatch);
  const module = new (wasmGlobal().Module)(found.bytes);
  useReactor(module, instantiateWasmSync(module, QUIET));
  return running?.instance;
}

export function stopReactor(): void {
  if (running === undefined) return;
  stopped = running.module;
  running = undefined;
}

export function forgetReactor(): void {
  running = undefined;
  stopped = undefined;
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
