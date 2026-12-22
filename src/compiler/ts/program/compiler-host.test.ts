import { describe, expect, it } from 'bun:test';
import {
  compilerHost,
  hostOf,
  replaceCompilerHost,
  type NodeLikeProcess,
} from './compiler-host.js';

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
    expect(host.diskFileSystem()).toBeUndefined();
  });

  it('reads the disk through the file system of its Node process', () => {
    const disk = hostOf(node).diskFileSystem();
    const readFile = disk?.readFile;
    if (typeof readFile !== 'function') throw new Error('no disk file system');
    const manifest = `${node.cwd()}/package.json`;
    expect(JSON.parse(readFile(manifest as Parameters<typeof readFile>[0]) as string).name).toBe(
      'typeshade',
    );
  });

  it('keeps one disk file system for the life of the host', () => {
    const host = hostOf(node);
    expect(host.diskFileSystem()).toBe(host.diskFileSystem());
  });

  it('reads the wasm build of the installed package and its version', () => {
    const found = hostOf(node).wasmOnDisk();
    if (found === undefined || 'missing' in found) throw new Error('no wasm build on disk');
    expect(found?.version).toBe('7.1.2');
    expect(found?.typescriptVersion).toBe('7.1.2');
    expect(found?.bytes.byteLength).toBeGreaterThan(50_000_000);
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
