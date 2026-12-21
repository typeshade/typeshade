import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../service.js';

const SOURCE =
  '"use typeshade";\n' +
  'class Light {\n' +
  '  power: f32\n' +
  '}\n' +
  'const K = 2.\n' +
  'function lit(l: Light): f32 {\n' +
  '  return l.power * K\n' +
  '}\n' +
  'export function g(l: Light): f32 {\n' +
  '  return lit(l) + K\n' +
  '}\n';

function open(files: Readonly<Record<string, string>>) {
  const service = createTypeshadeLanguageService({
    readDocument: (uri) => files[uri],
  });
  for (const [uri, text] of Object.entries(files)) service.openDocument(uri, text);
  return service;
}

function locationsAt(source: string, needle: string, includeDeclaration: boolean, skip = 0) {
  const service = open({ '/a.shade.ts': source });
  const position = service.positionAt('/a.shade.ts', source.indexOf(needle) + skip);
  return service
    .getReferences('/a.shade.ts', position, { includeDeclaration })
    .map((location) => service.offsetAt(location.uri, location.range.start));
}

describe('getReferences', () => {
  it('lists the declaration and every use of a module constant', () => {
    const offsets = locationsAt(SOURCE, 'K =', true);
    expect(offsets).toEqual([
      SOURCE.indexOf('K ='),
      SOURCE.indexOf('K\n}'),
      SOURCE.lastIndexOf('K\n}'),
    ]);
  });

  it('leaves the declaration out when it is asked from the declaration', () => {
    const offsets = locationsAt(SOURCE, 'K =', false);
    expect(offsets).toEqual([SOURCE.indexOf('K\n}'), SOURCE.lastIndexOf('K\n}')]);
  });

  it('keeps the declaration when it is asked from a use, as TypeScript 5.6 did', () => {
    const fromUse = locationsAt(SOURCE, 'K\n}', false);
    expect(fromUse).toContain(SOURCE.indexOf('K ='));
  });

  it('answers the same at the keyword of a declaration as at its name', () => {
    for (const [keyword, name] of [
      ['const K', 'K ='],
      ['class Light', 'Light {'],
      ['function lit', 'lit('],
    ] as const) {
      expect(locationsAt(SOURCE, keyword, true), keyword).toEqual(locationsAt(SOURCE, name, true));
    }
  });

  it('answers a modifier of an exported function with the references of its name', () => {
    expect(locationsAt(SOURCE, 'export function g', true)).toEqual([SOURCE.indexOf('g(')]);
  });

  it('answers nothing at a literal or at a keyword without a name', () => {
    expect(locationsAt(SOURCE, '2.', true)).toEqual([]);
    expect(locationsAt(SOURCE, 'return l.power', true)).toEqual([]);
  });

  it('follows an import to the declaration in the other document', () => {
    const lib = '"use typeshade";\nexport function twice(x: f32): f32 {\n  return x * 2.\n}\n';
    const main =
      '"use typeshade";\nimport { twice } from "./lib.shade.ts";\n' +
      'export function f(x: f32): f32 {\n  return twice(x)\n}\n';
    const service = open({ '/p/lib.shade.ts': lib, '/p/main.shade.ts': main });
    const at = service.positionAt('/p/main.shade.ts', main.indexOf('twice(x)'));
    const uris = service.getReferences('/p/main.shade.ts', at).map((location) => location.uri);
    expect(new Set(uris)).toEqual(new Set(['/p/main.shade.ts', '/p/lib.shade.ts']));
  });

  it('lists an ambient declaration only when the adapter names the ambient file', () => {
    const source = '"use typeshade";\nexport function f(a: f32): f32 {\n  return a\n}\n';
    const named = createTypeshadeLanguageService({
      ambientLibUri: 'file:///lib.d.ts',
    });
    named.openDocument('/a.shade.ts', source);
    const at = named.positionAt('/a.shade.ts', source.indexOf('f32'));
    expect(named.getReferences('/a.shade.ts', at).map((l) => l.uri)).toContain('file:///lib.d.ts');
    const unnamed = open({ '/a.shade.ts': source });
    expect(unnamed.getReferences('/a.shade.ts', at).map((l) => l.uri)).not.toContain(
      'file:///lib.d.ts',
    );
  });

  it('lists the constructor keyword and each `new` of its class from the keyword', () => {
    const source =
      '"use typeshade";\nclass P {\n  v: f32\n  constructor(v: f32) {\n    this.v = v\n  }\n}\n' +
      'export function f(): f32 {\n  const p = new P(1.)\n  return p.v\n}\n';
    const offsets = locationsAt(source, 'constructor', true);
    expect(offsets).toContain(source.indexOf('constructor'));
    expect(offsets).toContain(source.indexOf('P(1.)'));
  });
});
