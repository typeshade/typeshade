import { instantiateWasmSync } from 'typescript/wasm';
import type { WasmReactorInstance, WebAssembly as ReactorWasm } from 'typescript/wasm';
import { compilerHost } from './compiler-host.js';
import { CompilerNotInitialized } from './not-initialized.js';
import { wasmVersionMismatch } from './wasm-version.js';

type WasmModule = ReactorWasm.Module;

const QUIET = { stdout: (): void => undefined, stderr: (): void => undefined };

interface WasmGlobal {
  readonly Module: new (bytes: Uint8Array) => WasmModule;
}

const wasmGlobal = (): WasmGlobal =>
  (globalThis as unknown as { readonly WebAssembly: WasmGlobal }).WebAssembly;

function moduleFromDisk(): WasmModule | undefined {
  const found = compilerHost().wasmOnDisk();
  if (found === undefined) return undefined;
  if ('missing' in found) throw new CompilerNotInitialized('no-build', found.missing);
  const mismatch = wasmVersionMismatch(found);
  if (mismatch !== undefined) throw new CompilerNotInitialized('no-build', mismatch);
  try {
    return new (wasmGlobal().Module)(found.bytes);
  } catch (error) {
    throw new CompilerNotInitialized('no-build', error);
  }
}

export function ownReactor(): WasmReactorInstance | undefined {
  if (compilerHost().nativeTransportResolves()) return undefined;
  const module = moduleFromDisk();
  if (module === undefined) throw new CompilerNotInitialized('not-initialized');
  try {
    return instantiateWasmSync(module, QUIET);
  } catch (error) {
    throw new CompilerNotInitialized('stopped', error);
  }
}
