import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE =
  '"use typeshade";\n' +
  'const WG: override<u32> = 8;\n' +
  'declare const data: storage<array<f32>, "read_write">;\n' +
  'function twice(@inout a: f32): f32 {\n' +
  '  return a\n' +
  '}\n' +
  '@compute\n' +
  'export function bare(gid: builtin<"global_invocation_id">) {\n' +
  '  data[gid.x] = 1.\n' +
  '}\n' +
  '@compute([WG])\n' +
  'export function sized(gid: builtin<"global_invocation_id">) {\n' +
  '  data[gid.x] = twice(2.)\n' +
  '}\n' +
  '@fragment\n' +
  'export function fs(): vec4 {\n' +
  '  return vec4(1., 0., 0., 1.)\n' +
  '}\n';

function open() {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', SOURCE);
  return service;
}

describe('navigation at a stage attribute and a removed qualifier', () => {
  it('returns the empty answer, without throwing, at every offset of a bare @compute', () => {
    const service = open();
    for (const marker of ['@compute\n']) {
      const start = SOURCE.indexOf(marker);
      const end = start + marker.trimEnd().length;
      for (let offset = start; offset <= end; offset++) {
        const position = service.positionAt('a.ts', offset);
        const at = `offset ${offset} in ${marker.trim()}`;
        expect(service.getDefinition('a.ts', position), at).toEqual([]);
        expect(service.prepareRename('a.ts', position), at).toBeUndefined();
        expect(service.rename('a.ts', position, 'nope'), at).toEqual({});
      }
    }
  });

  it('refuses the name of a stage attribute that is a call, and renames its argument', () => {
    const service = open();
    const call = SOURCE.indexOf('@compute([WG])');
    const name = service.positionAt('a.ts', call + 3);
    expect(service.prepareRename('a.ts', name)).toBeUndefined();
    expect(service.rename('a.ts', name, 'nope')).toEqual({});
    const argument = service.positionAt('a.ts', SOURCE.indexOf('WG])') + 1);
    expect(service.prepareRename('a.ts', argument)?.placeholder).toBe('WG');
    expect(service.rename('a.ts', argument, 'GROUP')['a.ts']).toHaveLength(2);
  });

  it('agrees between prepareRename and rename at every offset, and never throws', () => {
    const service = open();
    for (let offset = 0; offset <= SOURCE.length; offset++) {
      const position = service.positionAt('a.ts', offset);
      const at = `offset ${offset} (${JSON.stringify(SOURCE.slice(offset, offset + 8))})`;
      expect(() => service.getDefinition('a.ts', position), at).not.toThrow();
      const prepared = service.prepareRename('a.ts', position);
      const edits = service.rename('a.ts', position, 'renamed');
      if (prepared === undefined) expect(edits, at).toEqual({});
      else expect(Object.keys(edits).length, at).toBeGreaterThan(0);
    }
  });
});

describe('navigation into the ambient lib', () => {
  it('reports no definition and no reference of an ambient name when the adapter names no file', () => {
    const service = open();
    const position = service.positionAt('a.ts', SOURCE.indexOf('vec4'));
    expect(service.getDefinition('a.ts', position)).toEqual([]);
    const references = service.getReferences('a.ts', position, { includeDeclaration: true });
    expect(references.length).toBeGreaterThan(0);
    expect(references.every((reference) => reference.uri === 'a.ts')).toBe(true);
  });
});
