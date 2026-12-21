import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { reflect } from '../../core/reflect.js';

const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => d.message);

const wgslOf = (src: string): string => {
  const r = compile(src);
  expect(r.diagnostics.filter((d) => d.category === 'error').map((d) => d.message)).toEqual([]);
  return r.wgsl ?? '';
};

const compute = (bindings: string, body: string): string => `"use typeshade"
${bindings}
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
${body}
}
`;

describe('the binding', () => {
  it('declares as a handle, with the format and the access inside the type', () => {
    const wgsl = wgslOf(
      compute(
        `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
        `  textureStore(dst, vec2i(i32(gid.x), 0), vec4(1., 0., 0., 1.))`,
      ),
    );
    expect(wgsl).toContain('@group(0) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;');
    expect(wgsl).toContain(
      'textureStore(dst, vec2<i32>(i32(gid.x), 0), vec4<f32>(1.0, 0.0, 0.0, 1.0));',
    );
  });

  it('takes the array form', () => {
    const wgsl = wgslOf(
      compute(
        `declare const dst: texture_storage_2d_array<"rgba8unorm", "write">`,
        `  textureStore(dst, vec2i(i32(gid.x), 0), 0, vec4(1., 0., 0., 1.))`,
      ),
    );
    expect(wgsl).toContain('var dst: texture_storage_2d_array<rgba8unorm, write>;');
  });

  it('retypes the array layer to an integer, and refuses a fractional one', () => {
    const store = wgslOf(
      compute(
        `declare const dst: texture_storage_2d_array<"rgba8unorm", "write">`,
        `  textureStore(dst, vec2i(i32(gid.x), 0), 0, vec4(1., 0., 0., 1.))`,
      ),
    );
    expect(store).toContain(
      'textureStore(dst, vec2<i32>(i32(gid.x), 0), 0, vec4<f32>(1.0, 0.0, 0.0, 1.0));',
    );
    const load = wgslOf(
      compute(
        `declare const src: texture_storage_2d_array<"r32float", "read">\ndeclare const out: storage<array<vec4>, "read_write">`,
        `  out[gid.x] = textureLoad(src, vec2i(0, 0), 1)`,
      ),
    );
    expect(load).toContain('textureLoad(src, vec2<i32>(0, 0), 1)');
    expect(store).not.toMatch(/0\.0,\s*vec4/);
    expect(
      errorsOf(
        compute(
          `declare const dst: texture_storage_2d_array<"rgba8unorm", "write">`,
          `  textureStore(dst, vec2i(0, 0), 1.5, vec4(1., 0., 0., 1.))`,
        ),
      ),
    ).toEqual([
      'A texture layer must be a whole number of 0 or more, got 1.5. WGSL rejects a fractional or negative one and GLSL ES 3.00 silently rounds it, so the two targets would disagree.',
    ]);
  });

  it('refuses a coordinate of the wrong width or element kind on a storage texture', () => {
    expect(
      errorsOf(
        compute(
          `declare const src: texture_storage_2d<"r32float", "read">\ndeclare const out: storage<array<vec4>, "read_write">`,
          `  out[gid.x] = textureLoad(src, vec3i(0, 0, 0))`,
        ),
      ),
    ).toEqual([
      'textureLoad on a texture_storage_2d<"r32float", "read"> takes a vec2 coordinate; got vec3i.',
    ]);
    expect(
      errorsOf(
        compute(
          `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
          `  textureStore(dst, vec3i(0, 0, 0), vec4(1., 0., 0., 1.))`,
        ),
      ),
    ).toEqual([
      'textureStore on a texture_storage_2d<"rgba8unorm", "write"> takes a vec2 coordinate; got vec3i.',
    ]);
    expect(
      errorsOf(
        compute(
          `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
          `  textureStore(dst, vec2(0., 0.), vec4(1., 0., 0., 1.))`,
        ),
      ),
    ).toEqual([
      'textureStore on a texture_storage_2d<"rgba8unorm", "write"> takes an integer coordinate, an i32 or a u32; got vec2.',
    ]);
    expect(
      wgslOf(
        compute(
          `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
          `  textureStore(dst, vec2u(gid.x, gid.y), vec4(1., 0., 0., 1.))`,
        ),
      ),
    ).toContain('textureStore(dst, vec2<u32>(gid.x, gid.y), vec4<f32>(1.0, 0.0, 0.0, 1.0));');
  });

  it('refuses a read of a writable storage texture from a vertex entry', () => {
    const vs = (decl: string, body: string): string => `"use typeshade"
interface Clip { pos: builtin<"position"> }
${decl}
@vertex export function vs(i: builtin<"vertex_index">): Clip {
${body}
}
`;
    expect(
      errorsOf(
        vs(
          `declare const acc: texture_storage_2d<"r32float", "read_write">`,
          `  const v = textureLoad(acc, vec2i(0, 0))\n  return { pos: vec4(v.x, 0., 0., 1.) }`,
        ),
      ),
    ).toEqual([
      '"textureLoad" is only valid in a fragment or compute shader; "vs" is a vertex entry. A storage texture declared "read_write" must not be reached from a vertex stage at all, so reading or measuring one there is refused with writing it. (A "write" one refuses the read itself, whatever the stage.)',
    ]);
    expect(
      errorsOf(
        vs(
          `declare const acc: texture_storage_2d<"r32float", "read">`,
          `  const v = textureLoad(acc, vec2i(0, 0))\n  return { pos: vec4(v.x, 0., 0., 1.) }`,
        ),
      ),
    ).toEqual([]);
  });

  it('answers textureNumLayers on a storage array', () => {
    const wgsl = wgslOf(
      compute(
        `declare const src: texture_storage_2d_array<"r32float", "read">\ndeclare const out: storage<array<u32>, "read_write">`,
        `  out[gid.x] = textureNumLayers(src)`,
      ),
    );
    expect(wgsl).toContain('textureNumLayers(src)');
    expect(
      errorsOf(
        compute(
          `declare const src: texture_storage_2d<"r32float", "read">\ndeclare const out: storage<array<u32>, "read_write">`,
          `  out[gid.x] = textureNumLayers(src)`,
        ),
      ),
    ).toEqual([
      'textureNumLayers needs a texture_storage_2d_array; "texture_storage_2d<"r32float", "read">" has no layers.',
    ]);
  });

  it('takes bgra8unorm at write, refuses it at read, and derives the capability', () => {
    const src = compute(
      `declare const dst: texture_storage_2d<"bgra8unorm", "write">`,
      `  textureStore(dst, vec2i(i32(gid.x), 0), vec4(1., 0., 0., 1.))`,
    );
    expect(errorsOf(src)).toEqual([]);
    const r = compile(src);
    expect(r.wgsl).toContain('texture_storage_2d<bgra8unorm, write>');
    expect(reflect(r.module!).requiredFeatures).toContain('bgra8unormStorage');
    expect(
      reflect(
        compile(
          compute(
            `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
            `  textureStore(dst, vec2i(i32(gid.x), 0), vec4(1., 0., 0., 1.))`,
          ),
        ).module!,
      ).requiredFeatures,
    ).not.toContain('bgra8unormStorage');
    for (const access of ['read', 'read_write']) {
      expect(
        errorsOf(
          compute(
            `declare const dst: texture_storage_2d<"bgra8unorm", "${access}">`,
            `  textureStore(dst, vec2i(i32(gid.x), 0), vec4(1., 0., 0., 1.))`,
          ),
        )[0],
      ).toContain('"bgra8unorm" is "write" only.');
    }
  });

  it('reports the WGSL language feature a readable storage texture needs', () => {
    const readable = compile(
      compute(
        `declare const src: texture_storage_2d<"r32float", "read">\ndeclare const out: storage<array<u32>, "read_write">`,
        `  out[gid.x] = textureDimensions(src).x`,
      ),
    );
    expect(reflect(readable.module!).requiredLanguageFeatures).toEqual([
      'readonly_and_readwrite_storage_textures',
    ]);
    expect(readable.wgsl).toContain('requires readonly_and_readwrite_storage_textures;');
    const writeOnly = compile(
      compute(
        `declare const dst: texture_storage_2d<"r32float", "write">`,
        `  textureStore(dst, vec2i(i32(gid.x), 0), vec4(1., 0., 0., 1.))`,
      ),
    );
    expect(reflect(writeOnly.module!).requiredLanguageFeatures).toEqual([]);
  });

  it('refuses a mip level on a storage textureDimensions, which has no levels', () => {
    expect(
      errorsOf(
        compute(
          `declare const src: texture_storage_2d<"r32float", "read">\ndeclare const out: storage<array<u32>, "read_write">`,
          `  out[gid.x] = textureDimensions(src, 0).x`,
        ),
      ),
    ).toEqual([
      'textureDimensions on a texture_storage_2d<"r32float", "read"> takes the texture alone: a ' +
        'storage texture has one mip level, so there is no level to ask for.',
    ]);
    expect(
      wgslOf(
        compute(
          `declare const src: texture_storage_2d<"r32float", "read">\ndeclare const out: storage<array<u32>, "read_write">`,
          `  out[gid.x] = textureDimensions(src).x`,
        ),
      ),
    ).toContain('textureDimensions(src)');
  });

  it('refuses a QUERY of a writable storage texture from a vertex entry too', () => {
    const vs = (decl: string): string => `"use typeshade"
interface Clip { pos: builtin<"position"> }
${decl}
@vertex export function vs(i: builtin<"vertex_index">): Clip {
  const d = textureDimensions(acc)
  return { pos: vec4(f32(d.x), 0., 0., 1.) }
}
`;
    expect(errorsOf(vs(`declare const acc: texture_storage_2d<"r32float", "read_write">`))).toEqual(
      [
        '"textureDimensions" is only valid in a fragment or compute shader; "vs" is a vertex entry. A storage texture declared "read_write" must not be reached from a vertex stage at all, so reading or measuring one there is refused with writing it. (A "write" one refuses the read itself, whatever the stage.)',
      ],
    );
    expect(errorsOf(vs(`declare const acc: texture_storage_2d<"r32float", "read">`))).toEqual([]);
  });

  it('refuses textureStore in a vertex entry, and in a helper the entry reaches', () => {
    const vertex = (fns: string): string => `"use typeshade"
declare const dst: texture_storage_2d<"rgba8unorm", "write">
interface Clip {
  pos: builtin<"position">;
}
${fns}
`;
    expect(
      errorsOf(
        vertex(`@vertex export function vs(i: builtin<"vertex_index">): Clip {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.))
  return { pos: vec4(0., 0., 0., 1.) }
}`),
      ),
    ).toEqual([
      '"textureStore" is only valid in a fragment or compute shader; "vs" is a vertex entry. WGSL allows a texture write in a fragment or compute stage only.',
    ]);
    expect(
      errorsOf(
        vertex(`function write(): void {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.))
}
@vertex export function vs(i: builtin<"vertex_index">): Clip {
  write()
  return { pos: vec4(0., 0., 0., 1.) }
}`),
      ),
    ).toEqual([
      '"textureStore" is only valid in a fragment or compute shader; "write" is reachable from the vertex entry "vs". WGSL allows a texture write in a fragment or compute stage only.',
    ]);
  });

  it('defaults the access mode to write, as the ambient lib does', () => {
    const wgsl = wgslOf(
      compute(
        `declare const dst: texture_storage_2d<"rgba8unorm">`,
        `  textureStore(dst, vec2i(i32(gid.x), 0), vec4(1.))`,
      ),
    );
    expect(wgsl).toContain('texture_storage_2d<rgba8unorm, write>');
  });

  it('is not a module variable', () => {
    const errors = errorsOf(`"use typeshade";
let dst: texture_storage_2d<"rgba8unorm", "write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2i(0, 0), vec4(1.));
}
`);
    expect(errors[0]).toContain(
      'a storage texture is a resource, declared bare with "declare const"',
    );
  });
});

describe('what the format decides', () => {
  it('stores a vec4u to an integer format', () => {
    const wgsl = wgslOf(
      compute(
        `declare const ids: texture_storage_2d<"rgba8uint", "write">`,
        `  textureStore(ids, vec2i(0, 0), vec4u(gid.x, gid.y, u32(1), u32(255)))`,
      ),
    );
    expect(wgsl).toContain('texture_storage_2d<rgba8uint, write>');
    expect(wgsl).toContain('vec4<u32>(gid.x, gid.y, 1u, 255u)');
  });

  it('refuses the wrong texel type, as Tint does, in its own words', () => {
    const errors = errorsOf(
      compute(
        `declare const ids: texture_storage_2d<"rgba8uint", "write">`,
        `  textureStore(ids, vec2i(0, 0), vec4(1.))`,
      ),
    );
    expect(errors[0]).toContain('stores a vec4u; got vec4');
    expect(errors[0]).toContain('a "…uint" format stores a vec4u');
  });
});

describe('what the access mode decides', () => {
  it('refuses a load from a write-only texture', () => {
    const errors = errorsOf(
      compute(
        `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
        `  textureStore(dst, vec2i(0, 0), textureLoad(dst, vec2i(0, 0)))`,
      ),
    );
    expect(errors[0]).toContain('is write-only, so textureLoad cannot read it');
  });

  it('refuses a store to a read-only texture', () => {
    const errors = errorsOf(
      compute(
        `declare const src: texture_storage_2d<"rgba8unorm", "read">`,
        `  textureStore(src, vec2i(0, 0), vec4(1.))`,
      ),
    );
    expect(errors[0]).toContain('is read-only, so textureStore cannot write it');
  });

  it('takes both ways on a format a device reads and writes', () => {
    const wgsl = wgslOf(
      compute(
        `declare const acc: texture_storage_2d<"r32float", "read_write">`,
        `  const old = textureLoad(acc, vec2i(0, 0))\n  textureStore(acc, vec2i(0, 0), vec4(old.x + 1., 0., 0., 0.))`,
      ),
    );
    expect(wgsl).toContain('texture_storage_2d<r32float, read_write>');
    expect(wgsl).toContain('textureLoad(acc,');
    expect(wgsl).toContain('textureStore(acc,');
  });
});

describe('what a DEVICE refuses and Tint does not', () => {
  it('refuses read_write on a format no device reads and writes, in one sentence', () => {
    const errors = errorsOf(
      compute(
        `declare const acc: texture_storage_2d<"rgba8unorm", "read_write">`,
        `  textureStore(acc, vec2i(0, 0), vec4(1.))`,
      ),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"rgba8unorm" cannot be read_write');
    expect(errors[0]).toContain('"r32uint", "r32sint", "r32float"');
  });

  it('refuses a format outside the sixteen every device stores to', () => {
    const errors = errorsOf(
      compute(
        `declare const dst: texture_storage_2d<"rg16float", "write">`,
        `  textureStore(dst, vec2i(0, 0), vec4(1.))`,
      ),
    );
    expect(errors[0]).toContain('needs a texel format written as a string');
    expect(errors[0]).toContain('fails when the host builds the bind group');
  });
});

describe('a sampled texture and a storage one are different things', () => {
  it('refuses textureStore on a sampled texture, naming the declaration to write', () => {
    const errors = errorsOf(
      compute(`declare const tex: texture_2d<f32>`, `  textureStore(tex, vec2i(0, 0), vec4(1.))`),
    );
    expect(errors[0]).toContain('is a sampled texture, which is read through a sampler');
    expect(errors[0]).toContain('texture_storage_2d<"rgba8unorm", "write">');
  });

  it('refuses textureSample on a storage texture, naming what does read it', () => {
    const errors = errorsOf(
      compute(
        `declare const dst: texture_storage_2d<"rgba8unorm", "read">\ndeclare const smp: sampler`,
        `  const v = textureSample(dst, smp, vec2(0.5))\n  const _keep = v.x`,
      ),
    );
    expect(errors[0]).toContain('is a storage texture, which is read and written by texel');
    expect(errors[0]).toContain('textureLoad and textureStore');
  });
});

describe('what the host is told', () => {
  it('reflects the format and the access in WebGPU spelling', () => {
    const r = compile(
      compute(
        `declare const dst: texture_storage_2d<"rgba8unorm", "write">\ndeclare const acc: texture_storage_2d_array<"r32float", "read_write">`,
        `  textureStore(dst, vec2i(0, 0), vec4(1.))\n  textureStore(acc, vec2i(0, 0), 0, textureLoad(acc, vec2i(0, 0), 0))`,
      ),
    );
    expect(r.diagnostics.filter((d) => d.category === 'error').map((d) => d.message)).toEqual([]);
    const entries = reflect(r.module).bindGroups.flatMap((g) => g.entries);
    const dst = entries.find((e) => e.name === 'dst')!;
    expect(dst.resourceKind).toBe('storage-texture');
    expect(dst.storageFormat).toBe('rgba8unorm');
    expect(dst.storageAccess).toBe('write-only');
    expect(dst.textureDim).toBe('2d');
    const acc = entries.find((e) => e.name === 'acc')!;
    expect(acc.storageFormat).toBe('r32float');
    expect(acc.storageAccess).toBe('read-write');
    expect(acc.textureDim).toBe('2d-array');
  });

  it('requires the storageTexture capability, so GLSL fails closed', () => {
    const r = compile(
      compute(
        `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
        `  textureStore(dst, vec2i(0, 0), vec4(1.))`,
      ),
    );
    expect(reflect(r.module).requiredFeatures).toContain('storageTexture');
    expect(
      compile(
        compute(
          `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
          `  textureStore(dst, vec2i(0, 0), vec4(1.))`,
        ),
      ).glsl,
    ).toBeUndefined();
  });
});

describe('the write is an effect', () => {
  it('survives an optimizer that drops a pure call', () => {
    const wgsl = wgslOf(
      compute(
        `declare const dst: texture_storage_2d<"rgba8unorm", "write">`,
        `  textureStore(dst, vec2i(0, 0), vec4(0.25))\n  textureStore(dst, vec2i(1, 0), vec4(0.5))\n  textureStore(dst, vec2i(2, 0), vec4(0.75))`,
      ),
    );
    expect(wgsl.match(/textureStore\(/g)).toHaveLength(3);
  });
});

describe('what the storage path checks, and the two rows #164 closed', () => {
  const store = (decls: string, body: string): string => `"use typeshade"
${decls}
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
${body}
}
`;

  const WRONG_WIDTH = store(
    `declare const acc: texture_storage_2d<"r32float", "read_write">`,
    `  const v = textureLoad(acc, vec3i(0, 0, 0))
  textureStore(acc, vec2i(0, 0), v)`,
  );

  const VERTEX_READ = `"use typeshade";
declare const src: texture_storage_2d<"r32float", "read_write">;
interface Clip {
  pos: builtin<"position">;
}
@vertex export function vs(i: builtin<"vertex_index">): Clip {
  const v = textureLoad(src, vec2i(0, 0));
  return { pos: v };
}
`;

  it('refuses a coordinate of the wrong width, as on a sampled texture', () => {
    expect(errorsOf(WRONG_WIDTH)).toEqual([
      'textureLoad on a texture_storage_2d<"r32float", "read_write"> takes a vec2 coordinate; got vec3i.',
    ]);
    expect(compile(WRONG_WIDTH).wgsl).toBeUndefined();
  });

  it('takes the vec2 coordinate the refusal asks for', () => {
    const ok = store(
      `declare const acc: texture_storage_2d<"r32float", "read_write">`,
      `  const v = textureLoad(acc, vec2i(0, 0))
  textureStore(acc, vec2i(0, 0), v)`,
    );
    expect(errorsOf(ok)).toEqual([]);
    expect(wgslOf(ok)).toContain('textureLoad(acc, vec2<i32>(0, 0))');
  });

  it('refuses a storage read reachable from a vertex entry, naming the access mode', () => {
    const errors = errorsOf(VERTEX_READ);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"textureLoad" is only valid in a fragment or compute shader');
    expect(errors[0]).toContain('"vs" is a vertex entry');
    expect(errors[0]).toContain('must not be reached from a vertex stage');
  });
});
