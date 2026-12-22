import { compilerHost } from './compiler-host.js';
import type { WasmModule } from './wasm-reactor.js';

export type WasmSource = string | URL | Response | WebAssembly.Module;

const SCHEME = /^[a-z][a-z0-9+.-]+:/i;
const SERVED_HTML =
  "the server sent an HTML page in place of tsc.wasm. Under 'vite dev', exclude " +
  "'@typescript/typescript-wasip1-wasm' from optimizeDeps: the typeshade/vite plugin does this.";

interface NodeUrlApi {
  fileURLToPath(url: string | URL): string;
}

interface NodeFsApi {
  readFileSync(path: string): Uint8Array<ArrayBuffer>;
}

export function describeWasmSource(source: WasmSource): string {
  if (typeof source === 'string') return source;
  if (source instanceof URL) return source.href;
  if (source instanceof Response) return source.url === '' ? 'a Response' : source.url;
  return 'a WebAssembly.Module';
}

function filePathOf(source: string | URL): string | undefined {
  const url = compilerHost().nodeModule<NodeUrlApi>('node:url');
  if (url === undefined) return undefined;
  if (source instanceof URL)
    return source.protocol === 'file:' ? url.fileURLToPath(source) : undefined;
  if (source.startsWith('file:')) return url.fileURLToPath(source);
  return SCHEME.test(source) ? undefined : source;
}

async function compiledResponse(response: Response, from: string): Promise<WasmModule> {
  if (!response.ok) {
    throw new Error(`the server answered ${response.status} ${response.statusText} for ${from}`);
  }
  const type = response.headers.get('content-type') ?? '';
  if (type.startsWith('text/html')) throw new Error(SERVED_HTML);
  if (type.startsWith('application/wasm') && typeof WebAssembly.compileStreaming === 'function') {
    return WebAssembly.compileStreaming(response);
  }
  return WebAssembly.compile(await response.arrayBuffer());
}

export async function wasmModuleOf(source: WasmSource): Promise<WasmModule> {
  if (source instanceof WebAssembly.Module) return source;
  if (source instanceof Response) return compiledResponse(source, describeWasmSource(source));
  const path = filePathOf(source);
  if (path !== undefined) {
    const fs = compilerHost().nodeModule<NodeFsApi>('node:fs');
    if (fs !== undefined) return WebAssembly.compile(fs.readFileSync(path));
  }
  return compiledResponse(await fetch(source), describeWasmSource(source));
}
