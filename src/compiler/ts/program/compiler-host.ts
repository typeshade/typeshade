import type { FileSystemCallbacks } from 'typescript/fs';
import { diskFileSystem, type DiskFs } from './disk-file-system.js';
import { WASM_PACKAGE, wasmPackageMissing } from './wasm-version.js';
export type WasmOnDisk =
  | { readonly bytes: Uint8Array; readonly version: string; readonly typescriptVersion: string }
  | { readonly missing: Error };

export interface CompilerHost {
  readonly cwd: string | undefined;
  readonly syncWasmStart: boolean;
  nativeTransportResolves(): boolean;
  wasmOnDisk(): WasmOnDisk | undefined;
  diskFileSystem(): FileSystemCallbacks | undefined;
  nodeModule<T>(id: string): T | undefined;
}

export interface NodeLikeProcess {
  readonly platform: string;
  readonly arch: string;
  readonly versions: { readonly bun?: string };
  getBuiltinModule(id: string): unknown;
  cwd(): string;
}

interface NodeModuleApi {
  createRequire(from: string): { resolve(id: string): string };
}

interface NodeFsApi {
  readFileSync(path: string): Uint8Array;
  readFileSync(path: string, encoding: 'utf8'): string;
}

function nodeLikeProcess(): NodeLikeProcess | undefined {
  const process = (globalThis as { process?: Partial<NodeLikeProcess> }).process;
  return typeof process?.getBuiltinModule === 'function' ? (process as NodeLikeProcess) : undefined;
}

function resolver(process: NodeLikeProcess, from: string): { resolve(id: string): string } {
  return (process.getBuiltinModule('node:module') as NodeModuleApi).createRequire(from);
}

const here = (): string => (import.meta as unknown as { readonly url: string }).url;

function platformBinaryResolves(process: NodeLikeProcess): boolean {
  try {
    const typescript = resolver(process, here()).resolve('typescript/package.json');
    resolver(process, typescript).resolve(
      `@typescript/typescript-${process.platform}-${process.arch}/package.json`,
    );
    return true;
  } catch {
    return false;
  }
}

function readWasmOnDisk(process: NodeLikeProcess): WasmOnDisk | undefined {
  const fs = process.getBuiltinModule('node:fs') as NodeFsApi;
  let manifest: string;
  try {
    manifest = resolver(process, here()).resolve(`${WASM_PACKAGE}/package.json`);
  } catch (cause) {
    return { missing: wasmPackageMissing(cause) };
  }
  const wasm = resolver(process, manifest).resolve(`${WASM_PACKAGE}/lib/tsc.wasm`);
  const versionOf = (path: string): string =>
    (JSON.parse(fs.readFileSync(path, 'utf8')) as { version: string }).version;
  return {
    bytes: fs.readFileSync(wasm),
    version: versionOf(manifest),
    typescriptVersion: versionOf(resolver(process, here()).resolve('typescript/package.json')),
  };
}

export function hostOf(process: NodeLikeProcess | undefined): CompilerHost {
  let native: boolean | undefined;
  let disk: FileSystemCallbacks | undefined;
  return {
    cwd: process?.cwd(),
    syncWasmStart: process !== undefined || !('document' in globalThis),
    nativeTransportResolves: () =>
      (native ??=
        process !== undefined &&
        process.versions.bun === undefined &&
        process.getBuiltinModule('node:child_process') !== undefined &&
        platformBinaryResolves(process)),
    wasmOnDisk: () => (process === undefined ? undefined : readWasmOnDisk(process)),
    diskFileSystem: () =>
      process === undefined
        ? undefined
        : (disk ??= diskFileSystem(process.getBuiltinModule('node:fs') as DiskFs)),
    nodeModule: <T>(id: string) => process?.getBuiltinModule(id) as T | undefined,
  };
}

let host: CompilerHost | undefined;
const detected = new WeakSet<CompilerHost>();

export function compilerHost(): CompilerHost {
  if (host === undefined) {
    host = hostOf(nodeLikeProcess());
    detected.add(host);
  }
  return host;
}

export function compilerHostReplaced(): boolean {
  return host !== undefined && !detected.has(host);
}

export function replaceCompilerHost(replacement: CompilerHost | undefined): () => void {
  const before = host;
  host = replacement;
  return () => {
    host = before;
  };
}
