import { describe, expect, it, vi } from 'vitest';
import { glslOf, loadGlsl, type GlSource } from './gl-source.js';

const lazy = (texts: Record<string, string>, key: string): GlSource & { load: () => never } => {
  const load = vi.fn(async () => texts);
  return { load, key } as never;
};

describe('the GLSL of a program that a face loads when the WebGL2 tier runs it', () => {
  it('is the text itself when the face holds it inline', async () => {
    await loadGlsl('void main() {}');
    expect(glslOf('void main() {}')).toBe('void main() {}');
  });

  it('is refused before the module has loaded', () => {
    expect(() => glslOf(lazy({ g0: 'x' }, 'g0'))).toThrow(/not loaded yet/);
  });

  it('is the text of its key after one load, however many programs ask', async () => {
    const texts = { g0: 'first', g1: 'second' };
    const load = vi.fn(async () => texts);
    const first: GlSource = { load, key: 'g0' };
    const second: GlSource = { load, key: 'g1' };
    await Promise.all([loadGlsl(first), loadGlsl(second), loadGlsl(first)]);
    expect(glslOf(first)).toBe('first');
    expect(glslOf(second)).toBe('second');
    await loadGlsl(first);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('is refused when the module holds no text of the key', async () => {
    await expect(loadGlsl(lazy({ g0: 'x' }, 'g9'))).rejects.toThrow(/holds no text named "g9"/);
  });

  it('is refused again when the module failed to load', async () => {
    const source: GlSource = {
      load: async () => {
        throw new Error('chunk 404');
      },
      key: 'g0',
    };
    await expect(loadGlsl(source)).rejects.toThrow('chunk 404');
    expect(() => glslOf(source)).toThrow(/not loaded yet/);
  });
});
