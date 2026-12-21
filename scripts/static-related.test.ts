// The static resolver keeps every test that a change can reach, and every test for a setup change.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { preloadFiles, staticRelated } from './static-related.js';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'typeshade static related '));
  roots.push(root);
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE']) delete env[key];
  execFileSync('git', ['init', '--quiet'], { cwd: root, env, stdio: 'ignore' });
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  return root;
}

const leaf = 'export const value = 1;\n';
const none = 'export {};\n';

describe('static related tests', () => {
  it.each([
    ['import', "import { value } from './leaf.js'; void value;"],
    ['type import', "import type { value } from './leaf.js'; export type T = typeof value;"],
    ['re-export', "export { value } from './leaf.js';"],
    ['star re-export', "export * from './leaf.js';"],
    ['literal dynamic import', "export const load = () => import('./leaf.js');"],
    ['literal require', "export const load = () => require('./leaf.js');"],
  ])('reaches a test through a helper by %s', (_kind, bridge) => {
    const root = fixture({
      'src/leaf.ts': leaf,
      'src/bridge.ts': bridge,
      'src/a.test.ts': "import './bridge.js';\n",
      'src/b.test.ts': none,
    });
    expect(staticRelated(root, ['src/leaf.ts'])).toEqual(['src/a.test.ts']);
  });

  it('resolves .js to .ts, .mjs to .mts and a directory to its index file', () => {
    const root = fixture({
      'src/dir/index.ts': leaf,
      'src/plain.ts': leaf,
      'src/module.mts': leaf,
      'src/a.test.ts': "import './dir';\n",
      'src/b.test.ts': "import './plain.js';\n",
      'src/c.test.ts': "import './module.mjs';\n",
      'src/d.test.ts': none,
    });
    expect(staticRelated(root, ['src/dir/index.ts'])).toEqual(['src/a.test.ts']);
    expect(staticRelated(root, ['src/plain.ts'])).toEqual(['src/b.test.ts']);
    expect(staticRelated(root, ['src/module.mts'])).toEqual(['src/c.test.ts']);
  });

  it('follows a chain of imports and a test that imports another test', () => {
    const root = fixture({
      'src/leaf.ts': leaf,
      'src/one.ts': "export * from './leaf.js';\n",
      'src/two.ts': "export * from './one.js';\n",
      'src/shared.test.ts': "import './two.js';\n",
      'src/a.test.ts': "import './shared.test.js';\n",
      'src/b.test.ts': none,
    });
    expect(staticRelated(root, ['src/leaf.ts'])).toEqual(['src/a.test.ts', 'src/shared.test.ts']);
  });

  it('ignores a bare package and returns nothing for a module no test imports', () => {
    const root = fixture({
      'src/orphan.ts': leaf,
      'src/a.test.ts': "import 'node:path'; import 'some-package';\n",
    });
    expect(staticRelated(root, ['src/orphan.ts'])).toEqual([]);
  });

  it('returns the changed test itself', () => {
    const root = fixture({ 'src/a.test.ts': none, 'src/b.test.ts': none });
    expect(staticRelated(root, ['src/a.test.ts'])).toEqual(['src/a.test.ts']);
  });

  it('terminates on an import cycle', () => {
    const root = fixture({
      'src/one.ts': "import './two.js'; export const one = 1;\n",
      'src/two.ts': "import './one.js'; export const two = 2;\n",
      'src/a.test.ts': "import './one.js';\n",
      'src/b.test.ts': none,
    });
    expect(staticRelated(root, ['src/two.ts'])).toEqual(['src/a.test.ts']);
  });

  describe('setup files', () => {
    const setup = {
      'bunfig.toml': '[test]\npreload = ["./src/setup.ts"]\n',
      'src/setup.ts': "import './setup-input.js';\n",
      'src/setup-input.ts': leaf,
      'src/other.ts': leaf,
      'src/a.test.ts': none,
      'src/b.test.ts': none,
    };

    it('lists the preload of bunfig.toml and of the groups that exist', () => {
      const root = fixture({ ...setup, 'src/core/testing/no-inlining.ts': none });
      expect(preloadFiles(root).map((file) => file.slice(root.length + 1))).toEqual([
        'src/setup.ts',
        'src/core/testing/no-inlining.ts',
      ]);
    });

    it.each(['src/setup.ts', 'src/setup-input.ts', 'src/core/testing/no-inlining.ts'])(
      'returns every test when %s changes',
      (changed) => {
        const root = fixture({ ...setup, 'src/core/testing/no-inlining.ts': none });
        expect(staticRelated(root, [changed])).toEqual(['src/a.test.ts', 'src/b.test.ts']);
      },
    );

    it('narrows a change outside every setup file', () => {
      const root = fixture({ ...setup, 'src/a.test.ts': "import './other.js';\n" });
      expect(staticRelated(root, ['src/other.ts'])).toEqual(['src/a.test.ts']);
    });

    it.each([
      ['a file read', "import { readFileSync } from 'node:fs'; readFileSync('src/other.ts');"],
      ['a dynamic import by a variable name', 'const name = "x"; await import(name);'],
      ['a package', "import 'some-package';"],
    ])('returns every test when a setup file has %s', (_kind, source) => {
      const root = fixture({ ...setup, 'src/setup.ts': source });
      expect(staticRelated(root, ['src/other.ts'])).toEqual(['src/a.test.ts', 'src/b.test.ts']);
    });

    it('fails on a preload that is not a list of paths', () => {
      const root = fixture({ ...setup, 'bunfig.toml': '[test]\npreload = 5\n' });
      expect(() => staticRelated(root, ['src/other.ts'])).toThrow('not a list of paths');
    });

    it('treats a tree without bunfig.toml as having no setup file', () => {
      const root = fixture({ 'src/other.ts': leaf, 'src/a.test.ts': none, 'src/b.test.ts': none });
      expect(preloadFiles(root)).toEqual([]);
      expect(staticRelated(root, ['src/other.ts'])).toEqual([]);
    });
  });
  describe('the shader plugin', () => {
    const shader = {
      'bunfig.toml':
        '[test]\npreload = ["./src/testing/bun-typeshade-plugin.ts", "./src/setup.ts"]\n',
      'src/testing/bun-typeshade-plugin.ts':
        "import { plugin } from 'bun';\nimport { typeshade } from '../vite.js';\nplugin({ name: String(typeshade) });\n",
      'src/vite.ts': "import './compiler-part.js';\nexport const typeshade = 1;\n",
      'src/compiler-part.ts': leaf,
      'src/setup.ts': none,
      'src/m.shade.ts': leaf,
      'src/other.ts': leaf,
      'src/shader.test.ts': "import './m.shade.js';\n",
      'src/queried.test.ts': "import './other.js?typeshade-gl';\n",
      'src/plain.test.ts': none,
    };

    it.each(['src/compiler-part.ts', 'src/vite.ts', 'src/testing/bun-typeshade-plugin.ts'])(
      'selects only the tests that reach a shader module when %s changes',
      (changed) => {
        const root = fixture(shader);
        expect(staticRelated(root, [changed])).toEqual([
          'src/queried.test.ts',
          'src/shader.test.ts',
        ]);
      },
    );

    it('selects a test through a module that imports a shader module', () => {
      const root = fixture({
        ...shader,
        'src/uses-shader.ts': "import './m.shade.js';\n",
        'src/via.test.ts': "import './uses-shader.js';\n",
      });
      expect(staticRelated(root, ['src/vite.ts'])).toEqual([
        'src/queried.test.ts',
        'src/shader.test.ts',
        'src/via.test.ts',
      ]);
    });

    it('keeps the other setup files as roots of every test', () => {
      const root = fixture(shader);
      expect(staticRelated(root, ['src/setup.ts'])).toEqual([
        'src/plain.test.ts',
        'src/queried.test.ts',
        'src/shader.test.ts',
      ]);
    });

    it('still lists the plugin among the preload files', () => {
      const root = fixture(shader);
      expect(preloadFiles(root).map((file) => file.slice(root.length + 1))).toEqual([
        'src/testing/bun-typeshade-plugin.ts',
        'src/setup.ts',
      ]);
    });
  });
});
