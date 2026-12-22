import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

interface Chunk {
  readonly type: string;
  readonly fileName: string;
  readonly isEntry?: boolean;
  readonly imports?: readonly string[];
  readonly modules?: Readonly<Record<string, unknown>>;
}

async function chunksOfCreateDevice(): Promise<Chunk[]> {
  const dir = join(ROOT, 'dist', '.gpu-only-bundle');
  mkdirSync(dir, { recursive: true });
  try {
    const entry = join(dir, 'entry.ts');
    writeFileSync(
      entry,
      `import { createDevice } from ${JSON.stringify(resolve(ROOT, 'src/runtime.ts'))};\nconsole.log(createDevice);\n`,
    );
    const vite = (await import('vite')) as unknown as { build(config: object): Promise<unknown> };
    const result = (await vite.build({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      build: {
        write: false,
        minify: false,
        target: 'es2022',
        rollupOptions: { input: entry, external: [/^node:/], output: { format: 'es' } },
      },
    })) as { output: Chunk[] } | { output: Chunk[] }[];
    return (Array.isArray(result) ? result : [result]).flatMap((b) =>
      b.output.filter((o) => o.type === 'chunk'),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('a page that opens only GPU tiers (#1259)', () => {
  it('loads no CPU tier module with createDevice, and keeps the CPU tier as a chunk', async () => {
    const chunks = await chunksOfCreateDevice();
    const byName = new Map(chunks.map((c) => [c.fileName, c]));
    const eager = new Set<string>();
    const walk = (name: string): void => {
      if (eager.has(name)) return;
      eager.add(name);
      for (const next of byName.get(name)?.imports ?? []) walk(next);
    };
    for (const c of chunks) if (c.isEntry === true) walk(c.fileName);
    const isCpuTier = (id: string): boolean => /\/src\/rhi\/cpu\/device\.ts$/.test(id);
    const holders = (names: Iterable<string>): string[] =>
      [...names].filter((n) => Object.keys(byName.get(n)?.modules ?? {}).some(isCpuTier));
    expect(holders(eager)).toEqual([]);
    expect(holders(byName.keys()).length).toBeGreaterThan(0);
  }, 120_000);
});
