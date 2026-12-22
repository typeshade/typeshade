import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../service.js';

const SOURCE =
  '"use typeshade";\n' +
  'class Terrain {\n' +
  '  height: f32\n' +
  '  static lift(t: Terrain): f32 {\n' +
  '    return this.rise(t)\n' +
  '  }\n' +
  '  static rise(t: Terrain): f32 {\n' +
  '    return t.height\n' +
  '  }\n' +
  '}\n' +
  'const K = 2.\n' +
  'export function f(t: Terrain): f32 {\n' +
  '  return Terrain.lift(t) * K\n' +
  '}\n';

function service() {
  const s = createTypeshadeLanguageService();
  s.openDocument('/a.shade.ts', SOURCE);
  return s;
}

const at = (needle: string, skip = 0) => {
  const s = service();
  return { s, position: s.positionAt('/a.shade.ts', SOURCE.indexOf(needle) + skip) };
};

describe('prepareRename', () => {
  it('answers the name range and the name as placeholder', () => {
    const { s, position } = at('K =');
    const prepared = s.prepareRename('/a.shade.ts', position);
    expect(prepared?.placeholder).toBe('K');
    expect(s.offsetAt('/a.shade.ts', prepared!.range.start)).toBe(SOURCE.indexOf('K ='));
  });

  it('answers the name of a declaration at its keyword', () => {
    const { s, position } = at('const K');
    expect(s.prepareRename('/a.shade.ts', position)?.placeholder).toBe('K');
  });

  it('refuses a keyword that has no name, and a number', () => {
    for (const needle of ['return t.height', '2.', 'this.rise']) {
      const { s, position } = at(needle);
      expect(s.prepareRename('/a.shade.ts', position), needle).toBeUndefined();
      expect(s.rename('/a.shade.ts', position, 'x'), needle).toEqual({});
    }
  });
});

describe('rename', () => {
  it('edits the declaration and each use of a class, and never a `this`', () => {
    const { s, position } = at('Terrain {');
    const edits = s.rename('/a.shade.ts', position, 'Ground')['/a.shade.ts']!;
    const written = edits.map((edit) => {
      const start = s.offsetAt('/a.shade.ts', edit.range.start);
      return SOURCE.slice(start, s.offsetAt('/a.shade.ts', edit.range.end));
    });
    expect(written).toEqual(['Terrain', 'Terrain', 'Terrain', 'Terrain', 'Terrain']);
    expect(edits.every((edit) => edit.newText === 'Ground')).toBe(true);
  });

  it('edits the members of a class from a use', () => {
    const { s, position } = at('lift(t) * K');
    expect(s.rename('/a.shade.ts', position, 'raise')['/a.shade.ts']).toHaveLength(2);
  });

  it('edits both documents when a name is imported', () => {
    const lib = '"use typeshade";\nexport function twice(x: f32): f32 {\n  return x * 2.\n}\n';
    const main =
      '"use typeshade";\nimport { twice } from "./lib.shade.ts";\n' +
      'export function f(x: f32): f32 {\n  return twice(x)\n}\n';
    const files: Record<string, string> = { '/p/lib.shade.ts': lib, '/p/main.shade.ts': main };
    const multi = createTypeshadeLanguageService({ readDocument: (uri) => files[uri] });
    for (const [uri, text] of Object.entries(files)) multi.openDocument(uri, text);
    const position = multi.positionAt('/p/main.shade.ts', main.indexOf('twice(x)'));
    const edits = multi.rename('/p/main.shade.ts', position, 'double');
    expect(Object.keys(edits).sort()).toEqual(['/p/lib.shade.ts', '/p/main.shade.ts']);
  });
});
