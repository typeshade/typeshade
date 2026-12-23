import { describe, expect, it } from 'bun:test';
import { hostFace } from './host-face.js';

const SOURCE = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const FILE = '/app/lights.shade.ts';
const GL_MODULE = './lights.shade.ts?typeshade-gl';
const VERSION = '#version 300 es';

const count = (text: string, part: string): number => text.split(part).length - 1;

describe('the GLSL that a face carries', () => {
  it('stays in the generated module when the host names no GLSL module', () => {
    const face = hostFace(SOURCE, { fileName: FILE });
    expect(face.gl).toBeUndefined();
    expect(count(face.code!, VERSION)).toBeGreaterThanOrEqual(3);
    expect(face.code).not.toContain('__ts_gl');
  });

  it('moves to a second module that the generated module imports only when asked', () => {
    const inline = hostFace(SOURCE, { fileName: FILE }).code!;
    const face = hostFace(SOURCE, { fileName: FILE, glModule: GL_MODULE });
    const code = face.code!;
    expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(code).toContain(`import(${JSON.stringify(GL_MODULE)})`);
    expect(count(code, VERSION)).toBe(count(inline, VERSION) - 2);
    expect(count(face.gl!, VERSION)).toBe(2);
    const keys = [...face.gl!.matchAll(/^export const (\w+) = /gm)].map((m) => m[1]!);
    expect(keys).toHaveLength(2);
    for (const key of keys) expect(code).toContain(`{load:__ts_gl,key:"${key}"}`);
  });

  it('keeps the manifest, the default export, as it was', () => {
    const inline = hostFace(SOURCE, { fileName: FILE }).code!;
    const lazy = hostFace(SOURCE, { fileName: FILE, glModule: GL_MODULE }).code!;
    const manifest = (code: string): string =>
      code.split('\n').find((l) => l.startsWith('export default '))!;
    expect(manifest(lazy)).toBe(manifest(inline));
    expect(JSON.parse(manifest(lazy).slice('export default '.length, -1)).schema).toBe(5);
  });

  it('is no module at all for a face with no GLSL', () => {
    const face = hostFace('"use typeshade";\nexport function f(x: f32): f32 { return x; }\n', {
      fileName: FILE,
      glModule: GL_MODULE,
    });
    expect(face.gl).toBeUndefined();
    expect(face.code).not.toContain('__ts_gl');
  });

  it('names its texts apart from those of another file, so merged chunks never rename an export', () => {
    const keysOf = (fileName: string): string[] =>
      [
        ...hostFace(SOURCE, { fileName, glModule: GL_MODULE }).gl!.matchAll(
          /^export const (\w+) = /gm,
        ),
      ].map((m) => m[1]!);
    const [a, b] = [keysOf('/app/a/lights.shade.ts'), keysOf('/app/b/lights.shade.ts')];
    expect(a.some((key) => b.includes(key))).toBe(false);
    expect(keysOf('/app/a/lights.shade.ts')).toEqual(a);
  });
});
