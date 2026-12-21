import { describe, expect, it } from 'vitest';
import { AMBIENT_LIB_URI, AMBIENT_PROGRAM_PATH, ProgramPaths } from './program-paths.js';

describe('the program paths of a session', () => {
  it('keep a rooted uri as it is', () => {
    const paths = new ProgramPaths();
    expect(paths.programPathOf('/p/a.ts')).toBe('/p/a.ts');
  });

  it('root a relative uri, a uri with a scheme and a Windows path, under either spelling', () => {
    const paths = new ProgramPaths();
    expect(paths.programPathOf('a.ts')).toBe('/^uri/a.ts');
    expect(paths.programPathOf('file:///src/main.ts')).toBe('/^uri/file/src/main.ts');
    expect(paths.programPathOf('C:\\project\\main.ts')).toBe('/^uri/C/project/main.ts');
    expect(paths.programPathOf('C:/project/main.ts')).toBe('/^uri/C/project/main.ts');
  });

  it('give a different path to a different uri', () => {
    const paths = new ProgramPaths();
    expect(paths.programPathOf('file:///lib.ts')).not.toBe(paths.programPathOf('/lib.ts'));
    expect(paths.programPathOf('a.ts')).not.toBe(paths.programPathOf('/a.ts'));
  });

  it('map a path back to the uri it was made from', () => {
    const paths = new ProgramPaths();
    for (const uri of ['/p/a.ts', 'a.ts', 'file:///src/main.ts', 'C:/project/main.ts']) {
      expect(paths.uriOf(paths.programPathOf(uri))).toBe(uri);
    }
    expect(paths.uriOf('/never/seen.ts')).toBe('/never/seen.ts');
  });

  it('name the ambient lib by its own uri and a path no document can have', () => {
    const paths = new ProgramPaths();
    expect(paths.programPathOf(AMBIENT_LIB_URI)).toBe(AMBIENT_PROGRAM_PATH);
    expect(paths.uriOf(AMBIENT_PROGRAM_PATH)).toBe(AMBIENT_LIB_URI);
  });

  it('name the directory of a path', () => {
    const paths = new ProgramPaths();
    expect(paths.directoryOf('/p/a/b.ts')).toBe('/p/a');
    expect(paths.directoryOf('/b.ts')).toBe('/');
  });
});
