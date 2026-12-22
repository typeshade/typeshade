import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serverFS } from 'typescript/fs';
import type { FileSystemCallbacks, FileSystemEntries, FileSystemStat } from 'typescript/fs';
import { diskFileSystem, type DiskFs } from './disk-file-system.js';

function callback(
  callbacks: FileSystemCallbacks,
  name: keyof FileSystemCallbacks,
): (path: string) => unknown {
  const value: unknown = callbacks[name];
  if (typeof value !== 'function') throw new Error(`${name} is not a callback`);
  return value as (path: string) => unknown;
}

describe('diskFileSystem', () => {
  let root = '';
  const disk = diskFileSystem(fs as unknown as DiskFs);
  const readFile = callback(disk, 'readFile');
  const fileExists = callback(disk, 'fileExists');
  const directoryExists = callback(disk, 'directoryExists');
  const entries = callback(disk, 'getAccessibleEntries');
  const realpath = callback(disk, 'realpath');
  const stat = callback(disk, 'stat');

  beforeAll(() => {
    root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'disk-file-system-')));
    fs.mkdirSync(join(root, 'dir'));
    fs.writeFileSync(join(root, 'dir', 'a.ts'), 'export const a = 1;\n');
    fs.writeFileSync(join(root, 'empty.ts'), '');
    fs.symlinkSync(join(root, 'dir'), join(root, 'linked-dir'));
    fs.symlinkSync(join(root, 'empty.ts'), join(root, 'linked-file.ts'));
    fs.symlinkSync(join(root, 'nowhere'), join(root, 'dangling'));
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reads a file on disk, and an empty file as an empty text', () => {
    expect(readFile(join(root, 'dir', 'a.ts'))).toBe('export const a = 1;\n');
    expect(readFile(join(root, 'empty.ts'))).toBe('');
  });

  it('reads a missing file as undefined', () => {
    expect(readFile(join(root, 'missing.ts'))).toBeUndefined();
  });

  it('tells a file from a directory and from a missing path', () => {
    expect(fileExists(join(root, 'empty.ts'))).toBe(true);
    expect(fileExists(join(root, 'dir'))).toBe(false);
    expect(fileExists(join(root, 'missing.ts'))).toBe(false);
    expect(directoryExists(join(root, 'dir'))).toBe(true);
    expect(directoryExists(join(root, 'empty.ts'))).toBe(false);
    expect(directoryExists(join(root, 'missing'))).toBe(false);
  });

  it('lists a directory by kind, follows its links and leaves out a dangling one', () => {
    const listed = entries(root) as FileSystemEntries;
    expect([...listed.files].sort()).toEqual(['empty.ts', 'linked-file.ts']);
    expect([...listed.directories].sort()).toEqual(['dir', 'linked-dir']);
    expect([...(listed.symlinks ?? [])].sort()).toEqual(['linked-dir', 'linked-file.ts']);
  });

  it('lists a missing directory as empty', () => {
    expect(entries(join(root, 'missing'))).toEqual({ files: [], directories: [], symlinks: [] });
  });

  it('resolves a link to its target, and keeps a missing path as it is', () => {
    expect(realpath(join(root, 'linked-dir'))).toBe(join(root, 'dir'));
    expect(realpath(join(root, 'missing'))).toBe(join(root, 'missing'));
  });

  it('gives the mode, the size and the time of a file, and undefined for a missing one', () => {
    const found = stat(join(root, 'dir', 'a.ts')) as FileSystemStat;
    const real = fs.statSync(join(root, 'dir', 'a.ts'));
    expect(found).toEqual({ mode: real.mode, size: 20, mtime: real.mtime });
    expect(stat(join(root, 'missing.ts'))).toBeUndefined();
  });

  it('leaves the bundled libraries to the server', () => {
    const lib = 'bundled:///libs/lib.d.ts';
    for (const call of [readFile, fileExists, directoryExists, entries, realpath, stat])
      expect(call(lib)).toBe(serverFS.useOS);
  });

  it('refuses a write and a removal', () => {
    expect(disk.writeFile).toBe(serverFS.error);
    expect(disk.removeFile).toBe(serverFS.error);
  });
});
