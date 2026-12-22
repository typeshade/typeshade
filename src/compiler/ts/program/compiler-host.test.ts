import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  compilerHost,
  hostOf,
  replaceCompilerHost,
  type NodeLikeProcess,
} from './compiler-host.js';
import { resetCompilerTransport } from './init-compiler.js';

const node = (globalThis as unknown as { process: NodeLikeProcess }).process;

function processLike(overrides: Partial<NodeLikeProcess>): NodeLikeProcess {
  return {
    platform: node.platform,
    arch: node.arch,
    versions: {},
    getBuiltinModule: (id) => node.getBuiltinModule(id),
    cwd: () => node.cwd(),
    ...overrides,
  };
}

const UNREADABLE =
  '@typescript/typescript-wasip1-wasm is installed, but its wasm build could not be read: ' +
  'ENOENT: no such file or directory. Install the package again at the version of typescript.';

interface FsLike {
  readFileSync(path: string, encoding?: 'utf8'): string | Uint8Array;
}

function withoutTscWasm(): FsLike {
  const fs = node.getBuiltinModule('node:fs') as FsLike;
  return {
    readFileSync(path, encoding) {
      if (path.endsWith('tsc.wasm')) throw new Error('ENOENT: no such file or directory');
      return fs.readFileSync(path, encoding);
    },
  };
}

describe('the compiler host', () => {
  it('uses the native transport on Node when the platform binary resolves', () => {
    expect(hostOf(node).nativeTransportResolves()).toBe(true);
  });

  it('does not use the native transport on Bun', () => {
    expect(hostOf(processLike({ versions: { bun: '1.5.0' } })).nativeTransportResolves()).toBe(
      false,
    );
  });

  it('does not use the native transport when no platform package resolves', () => {
    expect(hostOf(processLike({ arch: 'no-such-arch' })).nativeTransportResolves()).toBe(false);
  });

  it('does not use the native transport where Node has no child_process', () => {
    const host = hostOf(
      processLike({
        getBuiltinModule: (id) =>
          id === 'node:child_process' ? undefined : node.getBuiltinModule(id),
      }),
    );
    expect(host.nativeTransportResolves()).toBe(false);
  });

  it('has neither transport nor a file system in a host with no Node process', () => {
    const host = hostOf(undefined);
    expect(host.nativeTransportResolves()).toBe(false);
    expect(host.wasmOnDisk()).toBeUndefined();
    expect(host.cwd).toBeUndefined();
    expect(host.nodeModule('node:fs')).toBeUndefined();
  });

  it('reads the wasm build of the installed package and its version', () => {
    const found = hostOf(node).wasmOnDisk();
    if (found === undefined || 'missing' in found) throw new Error('no wasm build on disk');
    expect(found?.version).toBe('7.1.2');
    expect(found?.typescriptVersion).toBe('7.1.2');
    expect(found?.bytes.byteLength).toBeGreaterThan(50_000_000);
  });

  it('reports a package whose tsc.wasm cannot be read as missing, and does not throw', () => {
    const unreadable = processLike({
      versions: { bun: '1.5.0' },
      getBuiltinModule: (id) => (id === 'node:fs' ? withoutTscWasm() : node.getBuiltinModule(id)),
    });
    const found = hostOf(unreadable).wasmOnDisk();
    expect(found !== undefined && 'missing' in found ? found.missing.message : found).toBe(
      UNREADABLE,
    );
    const restore = replaceCompilerHost(hostOf(unreadable));
    try {
      resetCompilerTransport();
      bothRefuse(
        '"use typeshade";\nexport function f(x: f32): f32 {\n  return x;\n}\n',
        'TS8081',
        `This host has no native TypeScript binary, and the TypeScript wasm build could not start. ${UNREADABLE}`,
      );
    } finally {
      restore();
      resetCompilerTransport();
    }
  });

  it('restores the host it replaced', () => {
    const before = compilerHost();
    const replacement = hostOf(undefined);
    const restore = replaceCompilerHost(replacement);
    try {
      expect(compilerHost()).toBe(replacement);
    } finally {
      restore();
    }
    expect(compilerHost()).toBe(before);
  });
});
