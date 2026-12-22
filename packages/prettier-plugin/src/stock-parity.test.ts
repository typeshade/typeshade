import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { describe, expect, it } from 'bun:test';
import { typeshadeFormatter } from './testing.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const CHUNKS = 8;

function trackedTypeScript(): string[] {
  return execFileSync('git', ['ls-files', '*.ts'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((path) => path.length > 0 && !path.endsWith('.shade.ts'));
}

async function stockOutput(text: string, filepath: string): Promise<string | undefined> {
  try {
    return await prettier.format(text, { filepath, parser: 'typescript' });
  } catch {
    return undefined;
  }
}

describe('a file stock Prettier formats formats byte-identical with the plugin', () => {
  const files = trackedTypeScript();

  it('reads every tracked .ts file, src/cli/bin.ts with its hashbang among them', () => {
    expect(files.length).toBeGreaterThan(1000);
    expect(readFileSync(join(ROOT, 'src/cli/bin.ts'), 'utf8').startsWith('#!')).toBe(true);
    expect(files).toContain('src/cli/bin.ts');
  });

  for (let chunk = 0; chunk < CHUNKS; chunk++) {
    it(`chunk ${chunk + 1} of ${CHUNKS}`, async () => {
      const differing: string[] = [];
      let compared = 0;
      for (const path of files.filter((_, index) => index % CHUNKS === chunk)) {
        const text = readFileSync(join(ROOT, path), 'utf8');
        const stock = await stockOutput(text, path);
        if (stock === undefined) continue;
        compared++;
        const withPlugin = await typeshadeFormatter.format(text, {
          filepath: path,
          parser: 'typeshade',
        });
        if (withPlugin !== stock) differing.push(path);
      }
      expect(differing).toEqual([]);
      expect(compared).toBeGreaterThan(300);
    });
  }
});
