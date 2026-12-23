import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { typeshade } from './vite.js';
import type { CacheKeyGenerator, VitestPluginContext } from './vite-cache-key.js';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const tempDir = (): string => {
  const root = join(import.meta.dirname, '..', '.bun-test');
  mkdirSync(root, { recursive: true });
  const d = mkdtempSync(join(root, 'typeshade-plain-'));
  dirs.push(d);
  return d;
};

const APP = `"use typeshade";
import { GAIN } from './layout';
export function brighten(x: f32): f32 { return x * GAIN; }
`;

const layout = (gain: number): string =>
  `export { GAIN } from './values';\nexport const unused = ${String(gain)};\n`;
const values = (gain: number): string => `export const GAIN = ${String(gain)};\n`;

describe('a shader that imports a plain file, through the plugin (Rule 3.9, change 0208)', () => {
  const project = (): { dir: string; app: string; leaf: string } => {
    const dir = tempDir();
    writeFileSync(join(dir, 'layout.ts'), layout(1));
    writeFileSync(join(dir, 'values.ts'), values(2));
    writeFileSync(join(dir, 'app.shade.ts'), APP);
    return { dir, app: join(dir, 'app.shade.ts'), leaf: join(dir, 'values.ts') };
  };

  it('watches each plain file read, and compiles again with the new value', async () => {
    const { dir, app, leaf } = project();
    const watched: string[] = [];
    const plugin = typeshade();
    const transform = async (): Promise<string> => {
      const out = await plugin.transform.call(
        { addWatchFile: (id: string) => void watched.push(id) } as never,
        APP,
        app,
      );
      return out!.code;
    };
    const before = await transform();
    expect(watched.sort()).toEqual(
      [join(dir, 'layout.ts'), leaf].map((f) => f.replace(/\\/g, '/')),
    );
    writeFileSync(leaf, values(3));
    const after = await transform();
    expect(before).toContain('* 2');
    expect(after).toContain('* 3');
  });

  it('changes the Vitest cache key with the plain file', () => {
    const { app, leaf } = project();
    let keyOf: CacheKeyGenerator | undefined;
    (
      typeshade() as unknown as { configureVitest(context: VitestPluginContext): void }
    ).configureVitest({ defineCacheKeyGenerator: (callback) => void (keyOf = callback) });
    const before = keyOf!({ id: app, sourceCode: APP });
    writeFileSync(leaf, values(3));
    expect(keyOf!({ id: app, sourceCode: APP })).not.toBe(before);
  });

  it('refuses the build with the sentence of the compiler', async () => {
    const { app, leaf } = project();
    writeFileSync(leaf, 'export let GAIN = 2;\n');
    await expect(typeshade().transform.call({} as never, APP, app)).rejects.toThrow(
      '"GAIN" is a variable of "./layout.ts"',
    );
  });
});
