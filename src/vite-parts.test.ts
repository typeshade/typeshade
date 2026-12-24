// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { resolvePart, withParts, type Parse } from './vite-parts.js';

const WRITE = 'import "typeshade-part:texture-write";';

describe('the imports that the plugin adds for the parts (change 0220)', () => {
  it('appends them, so that each line and the directive stay where they are', () => {
    const code = "#!/usr/bin/env node\n'use strict';\nexport const f = (t) => t.write(x) // end";
    expect(withParts('/app/a.js', code)).toBe(`${code}\n${WRITE}\n`);
  });

  it.each([
    ['fuse', 'd.fuse(f)', 'fuse'],
    ['array', 'd.array(f)', 'arrays'],
    ['arrayAs', 'd["arrayAs"]', 'arrays'],
    ['generateMipmaps', 't.generateMipmaps()', 'mipmaps'],
    ['write', 'const { write } = t', 'texture-write'],
    ['indirect', 'draw({ indirect: b })', 'indirect'],
  ])('reads the trigger %s', (_trigger, code, part) => {
    expect(withParts('/app/a.ts', code)).toBe(`${code}\nimport "typeshade-part:${part}";\n`);
  });

  it.each([
    ['another word', '/app/a.js', 'new Array(3); overwrite(); arrays.fused'],
    ['a style sheet', '/app/a.css', '.write {}'],
    ['a virtual module of a plugin', '\0commonjs-proxy:/app/a.js', 't.write()'],
    ['the style of a component', '/app/A.vue?vue&type=style&index=0', '.write {}'],
    ['an Astro page, which the server renders', '/app/A.astro', '<p>write</p>'],
    ['another copy of this package', '/app/node_modules/typeshade/src/x.ts', 't.write()'],
    ['a CommonJS module of the project', '/app/a.js', 'module.exports = (t) => t.write()'],
  ])('leaves %s', (_what, id, code) => {
    expect(withParts(id, code)).toBeUndefined();
  });

  it('gives a CommonJS module of a package a require, so that it stays CommonJS', () => {
    const code = 'module.exports = (t) => t.write()';
    expect(withParts('/app/node_modules/lib/index.js', code)).toBe(
      `${code}\n;require("typeshade-part:texture-write");\n`,
    );
  });

  it('asks the parser of the bundler whether a module has imports or exports', () => {
    const parse: Parse = () => ({ body: [{ type: 'ExpressionStatement' }] });
    const code = 'module.exports = "\\nexport default " + write';
    expect(withParts('/app/node_modules/lib/index.js', code, parse)).toContain('require(');
    expect(
      withParts('/app/node_modules/lib/index.js', 'export{write}', () => ({
        body: [{ type: 'ExportNamedDeclaration' }],
      })),
    ).toContain(`\n${WRITE}`);
  });

  it.each([
    [
      '/app/A.vue',
      '<script setup lang="ts" generic="T extends array<u>">\nt.write()\n</script>',
      `<script setup lang="ts" generic="T extends array<u>">import "typeshade-part:arrays";${WRITE}\nt.write()\n</script>`,
    ],
    [
      '/app/A.svelte',
      '<script lang="ts">\nt.write()\n</script>',
      `<script lang="ts">${WRITE}\nt.write()\n</script>`,
    ],
    [
      '/app/A.vue',
      '<template><b @click="$t.write()" /></template>',
      `<template><b @click="$t.write()" /></template>\n<script>${WRITE}</script>\n`,
    ],
  ])('adds them inside the script of the component %s', (id, code, expected) => {
    expect(withParts(id, code)).toBe(expected);
  });

  it.each([
    '/app/A.vue?vue&type=script&setup=true&lang.ts',
    '/app/A.astro?astro&type=script&index=0',
  ])('appends to the script module %s', (id) => {
    expect(withParts(id, 't.write()')).toBe(`t.write()\n${WRITE}\n`);
  });

  it('resolves the import to the module of the part, beside the plugin', () => {
    expect(resolvePart('/p/src/', 'file:///p/src/vite.ts', 'typeshade-part:fuse')).toBe(
      '/p/src/runtime/parts/fuse.ts',
    );
    expect(resolvePart('/p/dist/', 'file:///p/dist/vite.js', 'typeshade-part:fuse')).toBe(
      '/p/dist/runtime/parts/fuse.js',
    );
    expect(resolvePart('/p/src/', 'file:///p/src/vite.ts', 'typeshade/fuse')).toBeUndefined();
  });
});
