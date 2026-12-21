// Verifies: Rule 11.10.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'bun:test';
import { bothTake } from './testing/both-halves.js';
import { typeshade } from './vite.js';
import type { CacheKeyGenerator, VitestPluginContext } from './vite-cache-key.js';

const SOURCE = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

async function codeOf(
  options: Parameters<typeof typeshade>[0],
  command: 'build' | 'serve',
): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-compact-'));
  dirs.push(dir);
  const plugin = typeshade(options);
  plugin.configResolved({ command, root: dir });
  return (await plugin.transform(SOURCE, join(dir, 'a.shade.ts')))!.code;
}

const wgslOf = (code: string): string =>
  JSON.parse(/^const __ts_wgsl = ("(?:[^"\\]|\\.)*");$/m.exec(code)![1]!) as string;

describe('the plugin compacts shader text in a build only (change 0187)', () => {
  it('reads the source in both halves', () => {
    bothTake(SOURCE);
  });

  it('writes readable text in vite dev', async () => {
    const wgsl = wgslOf(await codeOf(undefined, 'serve'));
    expect(wgsl.split('\n').length).toBeGreaterThanOrEqual(3);
  });

  it('writes one line of WGSL and no comment in vite build', async () => {
    const wgsl = wgslOf(await codeOf(undefined, 'build'));
    expect(wgsl.split('\n').filter((l) => l !== '')).toHaveLength(1);
    expect(wgsl).not.toMatch(/\/\/|\/\*/);
  });

  it('keeps readable text in vite build with ir: true (Rule 11.10)', async () => {
    const wgsl = wgslOf(await codeOf({ ir: true }, 'build'));
    expect(wgsl.split('\n').length).toBeGreaterThanOrEqual(3);
  });

  it('puts the build mode in the Vitest cache key', () => {
    const keyIn = (command: 'build' | 'serve'): string => {
      let generator: CacheKeyGenerator | undefined;
      const plugin = typeshade() as unknown as {
        configureVitest(context: VitestPluginContext): void;
        configResolved(config: { command: string; root: string }): void;
      };
      plugin.configResolved({ command, root: '/r' });
      plugin.configureVitest({ defineCacheKeyGenerator: (cb) => void (generator = cb) });
      return String(generator!({ id: '/r/a.shade.ts', sourceCode: SOURCE }));
    };
    expect(keyIn('build')).not.toBe(keyIn('serve'));
  });
});
