// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { parseAst } from 'rollup/parseAst';
import { pathFrom, runtimeImports } from './device.js';

const read = (code: string) =>
  runtimeImports({ parse: (text) => parseAst(text) }, code, '/app/src/lib/a.ts', (path) =>
    path.startsWith('/app/vendor/pkg/src/'),
  );

describe('the module that may give a page a device (change 0220)', () => {
  it.each([
    ["import { a } from 'typeshade/runtime';"],
    ["import { a } from '../../vendor/pkg/src/runtime.ts';"],
    ['import { a } from "../../vendor/pkg/src";'],
    ["import { a } from '/app/vendor/pkg/src/runtime.ts';"],
    ["export const load = () => import('../../vendor/pkg/src/runtime.ts');"],
    ['export const load = () => import(`typeshade`);'],
  ])('is one that writes %s', (code) => {
    expect(read(code).runtime).toBe(true);
  });

  it.each([
    ["import { a } from './runtime.ts';"],
    ["import { a } from '../../vendor/pkg/other/runtime.ts';"],
    ["import { a } from '@gpu';"],
    ["export const path = '../../vendor/pkg/src/runtime.ts';"],
    ["import { a } from 'typeshade-tools';"],
  ])('is not one that writes %s', (code) => {
    expect(read(code).runtime).toBe(false);
  });

  it('lists what a module passes on', () => {
    const code = [
      "import make, { b } from '../../vendor/pkg/src/runtime.ts';",
      "export * from './one.js';",
      "export * as two from './two.js';",
      "export { c } from './three.js';",
      'export { b };',
      'export default make;',
    ].join('\n');
    expect(read(code).passedOn).toEqual([
      './one.js',
      './two.js',
      './three.js',
      '../../vendor/pkg/src/runtime.ts',
      '../../vendor/pkg/src/runtime.ts',
    ]);
  });

  it('keeps a path that is not relative to the importer', () => {
    expect([
      pathFrom('/a/b/c.ts', '../d'),
      pathFrom('/a/b/c.ts', '/d'),
      pathFrom('/a', 'd'),
    ]).toEqual(['/a/d', '/d', undefined]);
  });
});
