import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hostFace } from './index.js';
import { typeshade } from '../vite.js';
import { exampleSource } from '../../examples/_example-file.js';

const SOURCE = exampleSource('host-compute');

const dir = mkdtempSync(join(tmpdir(), 'typeshade-host-face-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('hostFace from typeshade/language-service', () => {
  it('gives the code and the view the Vite plugin gives for examples/hosts/host-compute', async () => {
    const file = join(dir, 'host-compute.shade.ts');
    writeFileSync(file, SOURCE);
    const served = typeshade();
    served.configResolved({ command: 'serve', root: dir });
    const plugin = await served.transform(SOURCE, file);
    const pluginView = readFileSync(join(dir, 'host-compute.shade.typeshade.ts'), 'utf8');

    const files = new Map([[file, SOURCE]]);
    const face = hostFace(SOURCE, { fileName: file, readDocument: (f) => files.get(f) });

    expect(face.diagnostics).toEqual([]);
    expect(face.code).toBeDefined();
    expect(face.view).toBeDefined();
    expect(plugin?.code).toBe(`import 'typeshade/fuse';\n${face.code}`);
    expect(face.view).toBe(pluginView);
    expect(face.code).toContain('typeshade/runtime/internal');
    expect(face.exports?.find((e) => e.name === 'scale')?.kind).toBe('compute');
  });

  it('reports a module that does not compile through diagnostics, with no code and no view', () => {
    const broken = SOURCE.replace('xs[gid.x] * k', 'xs[gid.x] * kk');
    const face = hostFace(broken, { fileName: 'broken.shade.ts', readDocument: () => undefined });
    expect(face.diagnostics.length).toBeGreaterThan(0);
    expect(face.code).toBeUndefined();
    expect(face.view).toBeUndefined();
  });
});
