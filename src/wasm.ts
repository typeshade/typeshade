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
 * Starts the compiler in a page or a Worker that compiles at run time, such as a playground. A site
 * compiles at build time with `typeshade/vite` and does not call it. Call it once before the first
 * `compile()`; the promise settles when `compile()` can run. With no argument it loads the wasm
 * build from `@typescript/typescript-wasip1-wasm`, an optional peer dependency at the version of
 * `typescript`. Pass the build as a URL, a path, a `Response` or a compiled `WebAssembly.Module` to
 * load it from elsewhere. Bun, and Node without the platform package, start it by themselves.
 *
 * On Node with the native binary, `initCompiler()` with no argument resolves at once, starts
 * nothing and keeps the native API, so one host file serves every host. A later
 * `initCompiler(wasm)` with an argument still closes the native API and moves the compiler to the
 * wasm build, which uses about 600 to 800 MB more memory. A call while an earlier start runs
 * returns the promise of that start and ignores its own argument. A call while the compiler starts
 * again after an internal failure waits for that start, then follows these rules. Once the wasm
 * build runs, a later call resolves at once and ignores its argument. A failed call leaves nothing
 * behind, so a later call tries again.
 *
 * After an internal failure of the wasm build, the compiler starts again by itself, and the failing
 * `compile()` runs once more. It reports `TS8081` when the second run fails too. On a browser main
 * thread the start runs in the background, nothing runs again by itself, and `compile()` reports
 * `TS8081` until `initCompiler()` resolves. The stack of the host limits the
 * nesting of a source. In Node 22, the first `compile()` gives `TS8081` near 263 nested parentheses
 * or 735 chained `else if`. After many compiles, it can throw a `RangeError` near 2150 levels.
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
