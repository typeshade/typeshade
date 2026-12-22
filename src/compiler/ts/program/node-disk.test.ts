import { describe, expect, it } from 'bun:test';
import { browserLikeHost } from '../../../testing/browser-like-host.js';
import { compilerHost, hostOf, type CompilerHost } from './compiler-host.js';
import { diskAccessOf } from './node-disk.js';

describe('diskAccessOf', () => {
  it('gives no disk to a host with no Node process, nor to a browser-like host', () => {
    expect(diskAccessOf(hostOf(undefined))).toBeUndefined();
    expect(diskAccessOf(browserLikeHost())).toBeUndefined();
  });

  it('reads the disk through the node:fs of the host, and keeps one access for the host', () => {
    const host = compilerHost();
    const disk = diskAccessOf(host);
    const readFile = disk?.callbacks.readFile;
    if (typeof readFile !== 'function') throw new Error('no disk file system');
    const manifest = `${host.cwd}/package.json` as Parameters<typeof readFile>[0];
    expect(JSON.parse(readFile(manifest) as string).name).toBe('typeshade');
    expect(diskAccessOf(host)).toBe(disk);
  });

  it('gives no disk to a host whose Node process has no node:util to decode with', () => {
    const host = compilerHost();
    const withoutUtil: CompilerHost = {
      ...host,
      nodeModule: <T>(id: string): T | undefined =>
        id === 'node:util' ? undefined : host.nodeModule<T>(id),
    };
    expect(diskAccessOf(withoutUtil)).toBeUndefined();
  });

  it('takes the case sensitivity of the disk, as the native host does', () => {
    expect(diskAccessOf(compilerHost())?.useCaseSensitiveFileNames).toBe(
      process.platform === 'linux',
    );
  });
});
