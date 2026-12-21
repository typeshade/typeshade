// Verifies: Rule 11.7, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { typeshade } from './vite.js';

const TEMP_ROOT = join(import.meta.dirname, '..', '.bun-test');
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const SHADER = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const LAZY_IMPORT = /import\("(\.\/[^"]+\?typeshade-[a-z]+)"\)/g;

describe('the second modules a generated module imports (changes 0183, 0195)', () => {
  it('are all answered by the plugin, for a host that serves them itself', async () => {
    mkdirSync(TEMP_ROOT, { recursive: true });
    const dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-query-modules-'));
    dirs.push(dir);
    const file = join(dir, 'ops.shade.ts');
    writeFileSync(file, SHADER);
    const plugin = typeshade();
    const main = (await plugin.transform(SHADER, file))!.code;
    const queries = [...main.matchAll(LAZY_IMPORT)].map((m) => m[1]!.split('?')[1]);
    expect(queries.sort()).toEqual(['typeshade-cpu', 'typeshade-gl']);
    for (const query of queries) {
      const served = await plugin.transform(SHADER, `${file}?${query}`);
      expect(served?.code, query).toBeTruthy();
    }
  });

  it('are all served by the journey harness, which serves the module itself', () => {
    const harness = readFileSync(
      join(import.meta.dirname, '..', 'journeys', '_harness.mjs'),
      'utf8',
    );
    for (const query of ['typeshade-gl', 'typeshade-cpu'])
      expect(harness, query).toContain(`?${query}`);
  });
});
