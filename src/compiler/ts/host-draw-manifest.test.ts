import { describe, expect, it } from 'bun:test';
import { webgl2Device } from '../../rhi/webgl2.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { GL_IMAGE } from '../../core/gl-image.js';
import type { DrawBinding, Layout } from '../../core/host-entry.js';
import { glImageTexture } from '../../runtime/host/draw-runtimes.js';
import { WORDS, elemOf, packBindingOf, slotOf } from '../../core/host-pack-binding.js';

const scalar = (t: 'f32' | 'i32' | 'u32'): Layout => ({ k: 's', t });
const buffer = (b: Partial<DrawBinding> & { layout: Layout }): DrawBinding =>
  ({
    name: 'b',
    group: 0,
    binding: 1,
    space: 'storage',
    writes: false,
    s: 's',
    ...b,
  }) as DrawBinding;

describe('the binding of a draw manifest', () => {
  it('takes the element type of the words of a storage buffer through nested arrays, and f32 for the rest', () => {
    const nest = (e: Layout): Layout => ({ k: 'a', n: null, st: 4, e });
    expect(elemOf(nest(nest(scalar('i32'))))).toBe('i32');
    expect(elemOf(nest({ k: 'v', n: 2, t: 'u32' }))).toBe('u32');
    expect(elemOf(scalar('u32'))).toBe('u32');
    expect(elemOf(nest(scalar('f32')))).toBe('f32');
    expect(elemOf(nest({ k: 's', t: 'f64' }))).toBe('f32');
    expect(elemOf({ k: 'm', c: 2, r: 2, cs: 8 })).toBe('f32');
  });

  it('renames an authored binding that takes a name the program runtime supplies, and no other', () => {
    expect(slotOf(buffer({ name: '_fp64', layout: scalar('f32') }))).toBe('_fp64$authored');
    expect(slotOf(buffer({ name: '_console', layout: scalar('f32') }))).toBe('_console$authored');
    expect(slotOf(buffer({ name: 'data', layout: scalar('f32') }))).toBe('data');
    const guard = {
      name: '_fp64',
      group: 0,
      binding: 2,
      space: 'texture',
      s: 't',
      guard: true,
    } as const;
    expect(slotOf(guard)).toBe('_fp64');
  });

  it('writes a buffer as 32-bit words, a storage buffer with its data texture, and a guard as injected', () => {
    const uniform = packBindingOf(buffer({ space: 'uniform', layout: scalar('f32') }), 'b');
    expect(uniform).toMatchObject({
      space: 'uniform',
      layout: WORDS,
      stages: ['fragment'],
      resource: { resourceKind: 'uniform-buffer' },
    });
    expect(uniform).not.toHaveProperty('dataTexture');
    const read = packBindingOf(
      buffer({ layout: { k: 'a', n: null, st: 4, e: scalar('u32') } }),
      'b',
    );
    expect(read).toMatchObject({
      access: 'read',
      layout: WORDS,
      dataTexture: { format: 'r32uint', lanes: 1 },
    });
    const write = packBindingOf(
      buffer({ rw: true, layout: scalar('i32') }),
      'b',
      'compute',
      'renamed',
    );
    expect(write).toMatchObject({
      name: 'renamed',
      emitted: 'b',
      access: 'read_write',
      stages: ['compute'],
      dataTexture: { format: 'r32sint' },
    });
    expect(read).toMatchObject({ emittedGlsl: 'b' });
    expect(packBindingOf(buffer({ layout: scalar('f32') }), 'b_')).toMatchObject({
      emittedGlsl: 'b_',
    });
    const handle = { name: 't', group: 0, binding: 2, space: 'texture', s: 't' } as const;
    expect(packBindingOf(handle, 't')).toMatchObject({ space: 'handle' });
    expect(packBindingOf(handle, 't')).not.toHaveProperty('injected');
    expect(packBindingOf({ ...handle, guard: true }, 't')).toMatchObject({ injected: true });
    expect(packBindingOf({ ...handle, space: 'sampler' }, 't').resource).toEqual({
      resourceKind: 'sampler',
    });
    expect(
      packBindingOf(
        {
          ...handle,
          space: 'storage-texture',
          storage: { format: 'r32float', access: 'write-only' },
        },
        't',
      ).resource,
    ).toEqual({
      resourceKind: 'storage-texture',
      storageFormat: 'r32float',
      storageAccess: 'write-only',
      textureDim: '2d',
    });
  });
});

describe('an image uploaded for a WebGL2 draw', () => {
  it('goes into an rgba8unorm texture, unflipped and not premultiplied, through the unit 0 of the context', () => {
    const fake = fakeGl();
    const rhi = webgl2Device(fake.gl);
    const source = {};
    const texture = glImageTexture(rhi, { source, width: 3, height: 2 });
    expect(texture.format).toBe('rgba8unorm');
    const seen = fake.calls.filter((c) =>
      /^(activeTexture|bindTexture|pixelStorei|texSubImage2D)\(/u.test(c),
    );
    const [activate, bind, ...rest] = seen.slice(-6);
    expect(activate).toBe(`activeTexture(${GL_IMAGE.TEXTURE0})`);
    expect(bind).toMatch(new RegExp(`^bindTexture\\(${GL_IMAGE.TEXTURE_2D},texture\\d+\\)$`, 'u'));
    expect(rest).toEqual([
      `pixelStorei(${GL_IMAGE.UNPACK_FLIP_Y_WEBGL},false)`,
      `pixelStorei(${GL_IMAGE.UNPACK_PREMULTIPLY_ALPHA_WEBGL},false)`,
      `texSubImage2D(${GL_IMAGE.TEXTURE_2D},0,0,0,${GL_IMAGE.RGBA},${GL_IMAGE.UNSIGNED_BYTE},object)`,
      `bindTexture(${GL_IMAGE.TEXTURE_2D},null)`,
    ]);
  });
});
