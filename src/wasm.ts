import { startCompiler, type PackagedWasm } from './compiler/ts/program/init-compiler.js';
import { wasmPackageMissing } from './compiler/ts/program/wasm-version.js';

async function packagedWasm(): Promise<PackagedWasm> {
  const typescript = await import('typescript/package.json', { with: { type: 'json' } });
  try {
    const [{ wasmURL }, manifest] = await Promise.all([
      import('@typescript/typescript-wasip1-wasm'),
      import('@typescript/typescript-wasip1-wasm/package.json', { with: { type: 'json' } }),
    ]);
    return {
      wasmURL,
      version: manifest.default.version,
      typescriptVersion: typescript.default.version,
    };
  } catch (error) {
    throw wasmPackageMissing(error);
  }
}

/**
 * Starts the compiler in a host that has no native TypeScript binary: a browser page, a Worker,
 * Bun, or Node without the platform package. Call it once before the first `compile()`; the
 * promise settles when `compile()` can run. With no argument it loads the TypeScript wasm build
 * from `@typescript/typescript-wasip1-wasm`, an optional peer dependency at the exact version of
 * `typescript`. Pass the wasm build as a URL, a path, a `Response` or a compiled
 * `WebAssembly.Module` to load it from elsewhere, for example a `Module` posted to a Worker.
 *
 * On Node with the native binary, `initCompiler()` resolves at once and loads nothing, so one
 * host file serves every host. A call while an earlier call runs returns the same promise. A call
 * after the compiler started resolves at once. A failed call leaves nothing behind, so a later
 * call tries again. After an internal failure of the wasm build, `compile()` reports `TS8081`
 * until `initCompiler()` runs again.
 *
 * A page with a Content Security Policy needs `'wasm-unsafe-eval'` in `script-src`.
 *
 * @example
 * ```ts
 * import { compile } from 'typeshade';
 * import { initCompiler } from 'typeshade/wasm';
 *
 * await initCompiler();
 * const result = compile(source);
 * ```
 */
export function initCompiler(wasm?: string | URL | Response | WebAssembly.Module): Promise<void> {
  return startCompiler(wasm, packagedWasm);
}
