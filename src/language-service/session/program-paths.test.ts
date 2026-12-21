import { describe, expect, it } from 'bun:test';
import { AMBIENT_LIB_URI, AMBIENT_PROGRAM_PATH, ProgramPaths } from './program-paths.js';

describe('the program paths of a session', () => {
  it('keep a rooted uri as it is', () => {
    const paths = new ProgramPaths();
    expect(paths.programPathOf('/p/a.ts')).toBe('/p/a.ts');
    expect(paths.programPathOf('/^uri/a.ts')).toBe('/^uri/%2F^uri/a.ts');
  });

  it('root a relative uri, a uri with a scheme and a Windows path, under either spelling', () => {
    const paths = new ProgramPaths();
    expect(paths.programPathOf('a.ts')).toBe('/^uri/a.ts');
    expect(paths.programPathOf('file:///src/main.ts')).toBe('/^uri/file%3A/%2F%2Fsrc/main.ts');
    expect(paths.programPathOf('C:\\project\\main.ts')).toBe('/^uri/C%3A/project/main.ts');
    expect(paths.programPathOf('C:/project/main.ts')).toBe('/^uri/C%3A/project/main.ts');
  });

  it('give a different path to every uri that could be taken for another', () => {
    const paths = new ProgramPaths();
    const uris = [
      'a.ts',
      '/a.ts',
      '/^uri/a.ts',
      '^uri/a.ts',
      'c:x',
      'c:/x',
      'c://x',
      '/c:/x',
      '../a.ts',
      './a.ts',
      '/p//a.ts',
      '/p/a.ts',
      'a%2Fb.ts',
      'a//b.ts',
      'a/b.ts',
      '/^typeshade/shade.d.ts',
    ];
    const made = uris.map((uri) => paths.programPathOf(uri));
    expect(new Set(made).size).toBe(uris.length);
    for (const path of made) expect(path).not.toMatch(/\/\/|\/\.\.?(\/|$)/);
  });

  it('map a path back to the uri it was made from, with no memory of it', () => {
    const uris = [
      '/p/a.ts',
      'a.ts',
      'file:///src/main.ts',
      'C:/project/main.ts',
      '/^uri/a.ts',
      'a//b/../c%.ts',
    ];
    for (const uri of uris) {
      expect(new ProgramPaths().uriOf(new ProgramPaths().programPathOf(uri))).toBe(uri);
    }
    expect(new ProgramPaths().uriOf('/never/seen.ts')).toBe('/never/seen.ts');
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
