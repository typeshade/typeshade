import { describe, expect, it } from 'vitest';
import { containingDirectoryOf, virtualFilesOf } from './virtual-files.js';

const HOST_NAMES = [
  'main.shade.ts',
  '/work/lib.shade.ts',
  'C:/work/lib.shade.ts',
  'file:///work/lib.shade.ts',
  '../up/lib.shade.ts',
  '/other/lib.shade.ts',
];

describe('virtualFilesOf', () => {
  const files = virtualFilesOf(HOST_NAMES);

  it('gives each file a rooted name that holds no part of its host name', () => {
    expect(files.programNames).toEqual([
      '/link/0/file.ts',
      '/link/1/file.ts',
      '/link/2/file.ts',
      '/link/3/file.ts',
      '/link/4/file.ts',
      '/link/5/file.ts',
    ]);
  });

  it('maps each host name to its program name and back', () => {
    for (const hostName of HOST_NAMES) {
      const programName = files.programNameOf(hostName)!;
      expect(files.hostNameOf(programName)).toBe(hostName);
    }
  });

  it('keeps two files with one base name apart', () => {
    expect(files.programNameOf('/work/lib.shade.ts')).not.toBe(
      files.programNameOf('/other/lib.shade.ts'),
    );
  });

  it('answers undefined for a name it does not hold', () => {
    expect(files.programNameOf('/work/other.shade.ts')).toBeUndefined();
    expect(files.hostNameOf('/link/9/file.ts')).toBeUndefined();
  });
});

describe('containingDirectoryOf', () => {
  it('gives the directory that a module resolution is keyed by', () => {
    expect(containingDirectoryOf('/link/3/file.ts')).toBe('/link/3');
  });
});
