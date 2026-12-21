// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { typeshade } from './vite.js';
import { hostFace } from './compiler/ts/host-face.js';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const TEMP_ROOT = join(import.meta.dirname, '..', '.bun-test');
const tempDir = (): string => {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const d = mkdtempSync(join(TEMP_ROOT, 'typeshade-vite-gl-'));
  dirs.push(d);
  return d;
};

const SHADER = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const VERSION = '#version 300 es';
const KERNEL_GLSL = 'uniform uvec4 _dispatch;';

interface Output {
  readonly output: readonly { readonly fileName: string; readonly code?: string }[];
}

describe('the GLSL module of a shader file, through the plugin', () => {
  it('is the same file with the query typeshade-gl, and holds what the face does not', async () => {
    const dir = tempDir();
    const file = join(dir, 'lights.shade.ts');
    writeFileSync(file, SHADER);
    const plugin = typeshade();
    plugin.configResolved({ command: 'build', root: dir });
    const main = (await plugin.transform(SHADER, file))!.code;
    const gl = (await plugin.transform(SHADER, `${file}?typeshade-gl`))!.code;
    const inline = hostFace(SHADER, { fileName: file, compact: true }).code!;
    expect(main.split(VERSION).length).toBe(inline.split(VERSION).length - 2);
    expect(main).toContain('import("./lights.shade.ts?typeshade-gl")');
    expect<unknown>(gl).toBe(
      hostFace(SHADER, {
        fileName: file,
        glModule: './lights.shade.ts?typeshade-gl',
        compact: true,
      }).gl,
    );
    expect(gl.split(VERSION).length - 1).toBe(2);
  });

  it('reads the files it imported again, so an edit to one reaches the GLSL', async () => {
    const dir = tempDir();
    const lib = join(dir, 'lib.shade.ts');
    const file = join(dir, 'app.shade.ts');
    const app = `"use typeshade";
import { gain } from "./lib.shade.ts";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * gain(); }
}
`;
    const write = (n: number): void =>
      writeFileSync(lib, `"use typeshade";\nexport function gain(): f32 { return ${n}.5; }\n`);
    write(2);
    writeFileSync(file, app);
    const plugin = typeshade();
    plugin.configResolved({ command: 'build', root: dir });
    await plugin.transform(app, file);
    expect((await plugin.transform(app, `${file}?typeshade-gl`))!.code).toContain('2.5');
    write(3);
    expect((await plugin.transform(app, `${file}?typeshade-gl`))!.code).toContain('3.5');
  });

  it('leaves the GLSL out of the main chunk of a build, in a chunk the page loads on demand', async () => {
    const { build } = await import('vite');
    const dir = tempDir();
    writeFileSync(join(dir, 'lights.shade.ts'), SHADER);
    writeFileSync(
      join(dir, 'main.ts'),
      "export { scale, paint } from './lights.shade.ts';\nexport const probe = 1;\n",
    );
    const out = (await build({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade()],
      resolve: {
        alias: { 'typeshade/runtime/internal': join(import.meta.dirname, 'runtime-internal.ts') },
      },
      build: {
        write: false,
        minify: false,
        lib: { entry: join(dir, 'main.ts'), formats: ['es'], fileName: 'main' },
      },
    })) as unknown as Output | Output[];
    const files = (Array.isArray(out) ? out[0]! : out).output;
    const holding = files.filter((f) => (f.code ?? '').includes(KERNEL_GLSL));
    const rest = files.filter((f) => !holding.includes(f));
    expect(holding.length).toBe(1);
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.some((f) => (f.code ?? '').includes(`import("./${holding[0]!.fileName}")`))).toBe(
      true,
    );
  });

  it('is resolved and loaded by a plain Rollup build, which does not resolve a query as Vite does', async () => {
    const { rollup } = await import('rollup');
    const dir = tempDir();
    writeFileSync(join(dir, 'lights.shade.ts'), SHADER);
    writeFileSync(join(dir, 'main.js'), "export { scale, paint } from './lights.shade.ts';\n");
    const bundle = await rollup({
      input: join(dir, 'main.js'),
      plugins: [typeshade()],
      external: ['typeshade/runtime/internal'],
      onwarn: () => undefined,
    });
    const { output } = await bundle.generate({ format: 'es' });
    await bundle.close();
    const holding = output.filter((o) => o.type === 'chunk' && o.code.includes(KERNEL_GLSL));
    expect(holding).toHaveLength(1);
    expect(output.length).toBeGreaterThan(1);
    const loader = new RegExp(
      `import\\(["']\\./${holding[0]!.fileName.replace('.', '\\.')}["']\\)`,
    );
    expect(output.some((o) => o.type === 'chunk' && loader.test(o.code))).toBe(true);
  });
});
