import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { serverFS } from 'typescript/fs';
import type { FileSystemCallbacks, FileSystemEntries, FileSystemStat } from 'typescript/fs';
import {
  caseSensitiveFileNames,
  decodeText,
  diskFileSystem,
  type DiskFs,
} from './disk-file-system.js';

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
  const disk = diskFileSystem(fs as unknown as DiskFs, TextDecoder);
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
    fs.writeFileSync(join(root, 'bom.ts'), new Uint8Array([0xef, 0xbb, 0xbf, 0x6c, 0x65, 0x74]));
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

  it('reads a file without its UTF-8 byte order mark', () => {
    expect(readFile(join(root, 'bom.ts'))).toBe('let');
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
    expect([...listed.files].sort()).toEqual(['bom.ts', 'empty.ts', 'linked-file.ts']);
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

describe('decodeText', () => {
  const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);

  it('decodes UTF-8 with and without a byte order mark, as the native compiler reads it', () => {
    expect(decodeText(bytes(0x6c, 0xc3, 0xbc), TextDecoder)).toBe('lü');
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, 0x6c, 0xc3, 0xbc), TextDecoder)).toBe('lü');
  });

  it('decodes UTF-16 by its byte order mark, little and big endian', () => {
    expect(decodeText(bytes(0xff, 0xfe, 0x6c, 0x00, 0xfc, 0x00), TextDecoder)).toBe('lü');
    expect(decodeText(bytes(0xfe, 0xff, 0x00, 0x6c, 0x00, 0xfc), TextDecoder)).toBe('lü');
  });

  it('keeps an empty file empty', () => {
    expect(decodeText(bytes(), TextDecoder)).toBe('');
    expect(decodeText(bytes(0xef, 0xbb, 0xbf), TextDecoder)).toBe('');
  });
});

describe('caseSensitiveFileNames', () => {
  const statsOf = (existing: readonly string[]): Pick<DiskFs, 'statSync'> => ({
    statSync: (path) =>
      existing.includes(path)
        ? { mode: 0, size: 0, mtime: new Date(0), isFile: () => true, isDirectory: () => false }
        : undefined,
  });

  it('is false on Windows, as the native host has it', () => {
    expect(caseSensitiveFileNames(statsOf([]), 'win32', '/a/Probe.ts')).toBe(false);
  });

  it('is false where the probe file answers under its swapped case, and true where it does not', () => {
    expect(caseSensitiveFileNames(statsOf(['/A/pROBE.TS']), 'darwin', '/a/Probe.ts')).toBe(false);
    expect(caseSensitiveFileNames(statsOf([]), 'linux', '/a/Probe.ts')).toBe(true);
  });

  it('is true for a probe with no letter to swap', () => {
    expect(caseSensitiveFileNames(statsOf(['/1/2']), 'darwin', '/1/2')).toBe(true);
  });

  it('reads this disk as the native host does: case-sensitive on Linux', () => {
    const probe = fileURLToPath(import.meta.url);
    expect(caseSensitiveFileNames(fs as unknown as DiskFs, process.platform, probe)).toBe(
      process.platform === 'linux',
    );
  });
});
