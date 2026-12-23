import { afterAll, describe, expect, it } from 'bun:test';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { typeshade } from './vite.js';

const TEMP_ROOT = join(import.meta.dirname, '..', '.bun-test');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const STRUCTS = `"use typeshade";
export class Body {
  mass: f32 = 0.;
}
export function bodies(xs: array<f32>): array<Body, 2> {
  return [{ mass: xs[0] }, { mass: xs[0] + 1. }];
}
`;

const SCALARS = `"use typeshade";
export function twice(xs: array<f32>): array<f32, 2> {
  return [xs[0], xs[0] * 2.];
}
`;

const page = (imports: string, body: string): string => `
import { createDevice } from ${JSON.stringify(join(import.meta.dirname, 'runtime.ts'))};
import { ${imports} } from './m.shade.ts';
const device = await createDevice({ prefer: ['cpu'] });
const result = ${body};
`;

interface Built {
  readonly modules: readonly string[];
  readonly file: string;
}

async function build(shader: string, main: string): Promise<Built> {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-struct-results-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'm.shade.ts'), shader);
  writeFileSync(join(dir, 'main.ts'), main);
  const { build: viteBuild } = await import('vite');
  const out = (await viteBuild({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    plugins: [typeshade()],
    resolve: {
      alias: {
        'typeshade/runtime/internal': join(import.meta.dirname, 'runtime-internal.ts'),
        'typeshade/fuse': join(import.meta.dirname, 'fuse.ts'),
      },
    },
    build: {
      outDir: join(dir, 'out'),
      minify: true,
      modulePreload: false,
      target: 'es2022',
      rollupOptions: {
        input: join(dir, 'main.ts'),
        output: { format: 'es', entryFileNames: 'main.mjs', chunkFileNames: '[name]-[hash].mjs' },
      },
    },
  })) as unknown as { output: { modules?: object }[] } | { output: { modules?: object }[] }[];
  const chunks = (Array.isArray(out) ? out[0]! : out).output;
  return {
    modules: chunks
      .flatMap((c) => Object.keys(c.modules ?? {}))
      .map((m) => m.replaceAll('\\', '/')),
    file: join(dir, 'out', 'main.mjs'),
  };
}

const run = async (file: string): Promise<string> =>
  (await promisify(execFile)(process.execPath, [file])).stdout.trim();

const RESOURCE = /\/src\/runtime\/(resource|resource-state|region)\.ts$/;

describe('a page that makes its arrays with createDevice() alone', () => {
  it('gets the Buffer of an array of structs from the generated module', async () => {
    const built = await build(
      STRUCTS,
      page(
        'bodies, Body',
        `bodies(device.array(new Float32Array([3])));
const read = await result.read();
console.log(JSON.stringify(read), read.every((b) => b instanceof Body))`,
      ),
    );
    expect(built.modules.filter((m) => RESOURCE.test(m))).toHaveLength(3);
    expect(await run(built.file)).toBe('[{"mass":3},{"mass":4}] true');
  }, 120_000);

  it('loads no Buffer of structs where no kernel returns one', async () => {
    const built = await build(
      SCALARS,
      page(
        'twice',
        `twice(device.array(new Float32Array([3])));
console.log(JSON.stringify(Array.from(await result.read())))`,
      ),
    );
    expect(built.modules.filter((m) => RESOURCE.test(m))).toEqual([]);
    expect(await run(built.file)).toBe('[3,6]');
  }, 120_000);
});
