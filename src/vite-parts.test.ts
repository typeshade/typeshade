// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { partsPlugin, shipsParts, withParts } from './vite-parts.js';

const ROOT = '/p/src/';
const added = (id: string, code: string): string | undefined =>
  withParts(ROOT, id, code)?.replace(/(typeshade-part:)[0-9a-z]+:[wd]+:/g, '$1');
const WRITE = 'import "\\u0000typeshade-part:texture-write";';

describe('the imports that the plugin adds to the built JavaScript (change 0220)', () => {
  it('leaves every part in a page when the plugin is bundled into a file away from the runtime', () => {
    const sources = `${import.meta.dirname}/`;
    expect(shipsParts(sources, `file://${sources}vite.ts`)).toBe(true);
    expect(shipsParts(sources, `file://${sources}vite.config.mjs`)).toBe(false);
    expect(shipsParts('/app/.build/', 'file:///app/.build/vite.config.mjs')).toBe(false);
  });

  it('appends them, so that each line and the directive stay where they are', () => {
    const code = "#!/usr/bin/env node\n'use strict';\nexport const f = (t) => t.write(x) // end";
    expect(added('/app/a.js', code)).toBe(`${code}\n${WRITE}\n`);
  });

  it.each([
    ['fuse', 'd.fuse(f)', 'fuse'],
    ['array', 'd.array(f)', 'arrays'],
    ['arrayAs', 'd["arrayAs"]', 'arrays'],
    ['generateMipmaps', 't.generateMipmaps()', 'mipmaps'],
    ['write', 'const { write } = t', 'texture-write'],
    ['indirect', 'draw({ indirect: b })', 'indirect'],
  ])('reads the trigger %s', (_trigger, code, part) => {
    expect(added('/app/a.ts', code)).toBe(`${code}\nimport "\\u0000typeshade-part:${part}";\n`);
  });

  it.each(['\0virtual:x', 'virtual:x', '/app/a.vue', '/app/A.svelte?x', '/app/u.civet'])(
    'reads the module %j, whatever its name is',
    (id) => {
      expect(added(id, 't.write()')).toBe(`t.write()\n${WRITE}\n`);
    },
  );

  it.each([
    ['another word', '/app/a.js', 'new Array(3); overwrite(); arrays.fused'],
    ['a shader module', '/app/a.shade.ts', 'const s = "array<u32>"'],
    ['another copy of this package', '/app/node_modules/typeshade/src/x.ts', 't.write()'],
    ['a module of this package', '/p/src/runtime/resources.ts', 't.write()'],
    ['a proxy of CommonJS', '\0/app/node_modules/a.js?commonjs-proxy', 't.write()'],
    ['the CommonJS helpers', '\0commonjsHelpers.js', 't.write()'],
  ])('leaves %s', (_what, id, code) => {
    expect(added(id, code)).toBeUndefined();
  });

  it.each(['/app/a.shade.ts', '/p/src/algorithms/face.ts', '/p/src/random/face.ts'])(
    'takes the arrays part for a kernel call of the generated module %s',
    (id) => {
      for (const call of ['__ts_rt.callKernel(k)', '__ts_rt.callMadeKernel(k)'])
        expect(added(id, call)).toBe(`${call}\nimport "\\u0000typeshade-part:arrays";\n`);
      expect(added(id, 'const s = "array<u32>"')).toBeUndefined();
    },
  );

  it('empties the module of all parts, of this package only', () => {
    expect(added('/p/src/runtime/parts/all.ts', "import './fuse.js';")).toBe('export {};\n');
    expect(added('/other/src/runtime/parts/all.ts', "import './fuse.js';")).toBe(
      'import \'./fuse.js\';\nimport "\\u0000typeshade-part:fuse";\n',
    );
  });

  it('gives each importer an import of its own', () => {
    expect(withParts(ROOT, '/app/a.js', 't.write()')).not.toBe(
      withParts(ROOT, '/app/b.js', 't.write()'),
    );
  });

  it('adds nothing to the module of the import', () => {
    expect(withParts(ROOT, '\0typeshade-part:x:w:texture-write', 'write()')).toBeUndefined();
  });

  it('resolves the import to a module of its own, which installs the part', () => {
    const plugin = partsPlugin('/p/dist/', 'file:///p/dist/vite.js', false);
    const none = { parse: () => undefined, resolve: () => Promise.resolve(null) };
    const resolved = (source: string) => plugin.resolveId.handler.call(none, source, undefined);
    expect(resolved('\0typeshade-part:x:w:fuse')).toEqual({
      id: '\0typeshade-part:x:w:fuse',
      moduleSideEffects: true,
    });
    expect(plugin.load.handler('\0typeshade-part:x:w:fuse')?.code).toBe(
      'import { install } from "\\u0000typeshade-part-module:fuse";\ninstall();\n',
    );
    expect(resolved('\0typeshade-part-module:fuse')).toEqual({
      id: '/p/dist/runtime/parts/fuse.js',
      moduleSideEffects: false,
    });
    expect(resolved('typeshade/fuse')).toBeNull();
  });
});
