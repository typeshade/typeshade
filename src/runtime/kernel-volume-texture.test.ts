// Verifies: Rule 11.11.
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../compiler/ts/host-face.js';
import { createTypeshadeLanguageService } from '../language-service/index.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { createDevice, type Device } from './device.js';

const RUNTIME = resolve(__dirname, 'host/runtime.ts');

const COPY = `"use typeshade";
export function copy(
  src: texture_2d<f32>,
  dst: texture_storage_2d<"rgba8unorm", "write">,
  n: u32,
) {
  for (let i: u32 = 0; i < n; i++) {
    textureStore(dst, vec2u(i, 0), textureLoad(src, vec2u(i, 0), 0));
  }
}
`;

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

async function loadCopy(): Promise<(...a: unknown[]) => Promise<unknown>> {
  const face = hostFace(COPY, { fileName: '/app/copy.shade.ts', runtime: RUNTIME });
  const service = createTypeshadeLanguageService();
  service.openDocument('/app/copy.shade.ts', COPY);
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  expect(
    service.getDiagnostics('/app/copy.shade.ts').filter((d) => d.severity === 'error'),
  ).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-volume-kernel-'));
  dirs.push(dir);
  const file = join(dir, 'copy.shade.mjs');
  writeFileSync(file, face.code!);
  return ((await import(/* @vite-ignore */ pathToFileURL(file).href)) as { copy: never }).copy;
}

describe.each([
  ['cpu', (): Promise<Device> => createDevice({ prefer: ['cpu'] })],
  ['webgl2', (): Promise<Device> => createDevice({ device: fakeGl().gl })],
] as const)('a 3D texture given to a kernel function on %s (change 0226)', (_tier, open) => {
  const refusal = (name: string): string =>
    `copy(): parameter "${name}" is a texture, and a 3D one is not supported yet: a kernel function binds a 2D texture (Rule 8.23).`;

  it('is refused for a sampled parameter and for a storage one, and no slice is read', async () => {
    const copy = await loadCopy();
    const device = await open();
    try {
      const flat = device.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
      const solid = device.texture({
        size: [2, 2, 2],
        dimension: '3d',
        format: 'rgba8unorm',
        storage: true,
      });
      await expect(copy(solid, flat, 2)).rejects.toThrow(refusal('src'));
      await expect(copy(flat, solid, 2)).rejects.toThrow(refusal('dst'));
    } finally {
      await device.dispose();
    }
  });
});
