import { compilerHost, compilerHostReplaced } from './compiler-host.js';
import { abandonSharedApi } from './session.js';
import { describeWasmSource, wasmModuleOf, type WasmSource } from './wasm-module.js';
import {
  forgetReactor,
  reactorRestart,
  runningReactor,
  runningReactorFromDisk,
  startReactor,
  stoppedReactorModule,
  type WasmModule,
} from './wasm-reactor.js';
import { WASM_PACKAGE, wasmVersionMismatch, type WasmVersions } from './wasm-version.js';

export interface PackagedWasm extends WasmVersions {
  readonly wasmURL: URL;
}

const CSP_REFUSED = /Content Security Policy/i;

let pending: Promise<void> | undefined;

function loadFailure(from: string, cause: unknown): Error {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (CSP_REFUSED.test(message)) {
    return new Error(
      `initCompiler could not compile the TypeScript wasm build from ${from}: the Content ` +
        "Security Policy of the page refuses WebAssembly. Add 'wasm-unsafe-eval' to script-src.",
      { cause },
    );
  }
  return new Error(
    `initCompiler could not load the TypeScript wasm build from ${from}: ${message}`,
    {
      cause,
    },
  );
}

async function packagedModule(packaged: () => Promise<PackagedWasm>): Promise<WasmModule> {
  const found = await packaged();
  const mismatch = wasmVersionMismatch(found);
  if (mismatch !== undefined) throw mismatch;
  return wasmModuleOf(found.wasmURL);
}

async function start(
  source: WasmSource | undefined,
  packaged: () => Promise<PackagedWasm>,
): Promise<void> {
  const kept = stoppedReactorModule();
  const from =
    source === undefined
      ? kept === undefined
        ? WASM_PACKAGE
        : 'the kept module'
      : describeWasmSource(source);
  let module: WasmModule;
  try {
    module =
      source !== undefined
        ? await wasmModuleOf(source)
        : (kept ?? (await packagedModule(packaged)));
  } catch (error) {
    throw loadFailure(from, error);
  }
  try {
    await startReactor(module);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `initCompiler could not start the TypeScript wasm build from ${from}: ${message}`,
      {
        cause: error,
      },
    );
  }
  abandonSharedApi();
}

export function startCompiler(
  source: WasmSource | undefined,
  packaged: () => Promise<PackagedWasm>,
): Promise<void> {
  if (pending !== undefined) return pending;
  const restart = reactorRestart();
  if (restart !== undefined) return restart.then(() => startCompiler(source, packaged));
  if (runningReactor() !== undefined) return Promise.resolve();
  const native =
    source === undefined &&
    stoppedReactorModule() === undefined &&
    compilerHost().nativeTransportResolves();
  if (native) return Promise.resolve();
  const started = start(source, packaged);
  const settle = (): void => {
    pending = undefined;
  };
  pending = started;
  started.then(settle, settle);
  return started;
}

export function resetCompilerTransport(): void {
  pending = undefined;
  abandonSharedApi();
  forgetReactor();
}

export function transportLeftChanged(): string[] {
  const left: string[] = [];
  const hostDefault = runningReactorFromDisk() && !compilerHost().nativeTransportResolves();
  if (runningReactor() !== undefined && !hostDefault) left.push('a wasm reactor runs');
  if (stoppedReactorModule() !== undefined) left.push('a stopped wasm module is kept');
  if (pending !== undefined || reactorRestart() !== undefined) left.push('a start is pending');
  if (compilerHostReplaced()) left.push('the compiler host is replaced');
  return left;
}
