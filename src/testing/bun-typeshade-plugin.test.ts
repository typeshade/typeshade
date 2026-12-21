import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TEMP_ROOT = join(import.meta.dirname, '..', '..', '.bun-test');
mkdirSync(TEMP_ROOT, { recursive: true });
const dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-plugin-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const SHADER = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
`;

describe('the Bun plugin that reads a shader file', () => {
  it('runs a file whose name ends in .shade.ts as the host face of the shader', async () => {
    const file = join(dir, 'face.shade.ts');
    writeFileSync(file, SHADER);
    const face = (await import(file)) as Record<string, unknown>;
    expect(typeof face['scale']).toBe('function');
  });

  it.each([
    [
      'gl',
      (exports: Record<string, unknown>) =>
        !('scale' in exports) &&
        Object.values(exports).some(
          (value) => typeof value === 'string' && value.startsWith('#version 300 es'),
        ),
    ],
    ['cpu', (exports: Record<string, unknown>) => typeof exports['default'] === 'function'],
  ] as const)('imports the module of the query ?typeshade-%s at run time', async (q, holds) => {
    writeFileSync(join(dir, `query-${q}.shade.ts`), SHADER);
    const importer = join(dir, `importer-${q}.ts`);
    writeFileSync(
      importer,
      `export const load = () => import('./query-${q}.shade.ts?typeshade-${q}');`,
    );
    const { load } = (await import(importer)) as { load(): Promise<Record<string, unknown>> };
    expect(holds(await load())).toBe(true);
  });
});
