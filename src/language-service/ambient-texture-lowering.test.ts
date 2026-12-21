// Verifies: Rule 12.7, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { ambientService } from './ambient-fixtures.js';

describe('the ambient texture declarations match what the compiler lowers', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };
  const FS = (decls: string, body: string): string =>
    `${decls}\n@fragment export function fs(): vec4 {\n${body}\n}`;

  it('accepts an unsigned coordinate on textureLoad and textureStore', () => {
    expect(
      diagnosticsOf(
        FS('declare const t: texture_2d<f32>', '  return textureLoad(t, vec2u(u32(0), u32(0)), 0)'),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS(
          'declare const d: texture_storage_2d<"rgba8unorm", "write">',
          '  textureStore(d, vec2u(u32(0), u32(0)), vec4(1., 0., 0., 1.))\n  return vec4(1.)',
        ),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS('declare const t: texture_2d<f32>', '  return textureLoad(t, vec2i(0, 0), 0)'),
      ),
    ).toEqual([]);
  });

  it('constrains the element of every sampled texture type', () => {
    expect(
      diagnosticsOf(FS('declare const t: texture_2d<bool>', '  return vec4(0., 0., 0., 1.)')).some(
        (d) => d.startsWith('typescript 2344'),
      ),
    ).toBe(true);
    for (const elem of ['f32', 'i32', 'u32']) {
      expect(
        diagnosticsOf(
          FS(
            `declare const t: texture_2d<${elem}>`,
            '  const v = textureLoad(t, vec2i(0, 0), 0)\n  return vec4(f32(v.x), 0., 0., 1.)',
          ),
        ),
        elem,
      ).toEqual([]);
    }
  });

  it('types textureLoad by the element, as the compiler does', () => {
    expect(
      diagnosticsOf(
        FS(
          'declare const t: texture_2d<u32>',
          '  const v: vec4u = textureLoad(t, vec2i(0, 0), 0)\n  return vec4(f32(v.x), 0., 0., 1.)',
        ),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS(
          'declare const t: texture_2d<i32>',
          '  const v: vec4i = textureLoad(t, vec2i(0, 0), 0)\n  return vec4(f32(v.x), 0., 0., 1.)',
        ),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS(
          'declare const t: texture_2d<u32>',
          '  const v: vec4 = textureLoad(t, vec2i(0, 0), 0)\n  return v',
        ),
      ),
    ).not.toEqual([]);
  });

  it('declares the level query and the storage layer count the compiler now takes', () => {
    expect(
      diagnosticsOf(
        FS(
          'declare const t: texture_2d<f32>',
          '  const d = textureDimensions(t, 0)\n  return vec4(f32(d.x), 0., 0., 1.)',
        ),
      ),
    ).toEqual([]);
    expect(
      diagnosticsOf(
        FS(
          'declare const a: texture_storage_2d_array<"r32float", "read">',
          '  return vec4(f32(textureNumLayers(a)), 0., 0., 1.)',
        ),
      ),
    ).toEqual([]);
  });

  it('admits bgra8unorm at write and refuses it at the other two, as a device does', () => {
    expect(
      diagnosticsOf(
        FS(
          'declare const dst: texture_storage_2d<"bgra8unorm", "write">',
          '  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.))\n  return vec4(0.)',
        ),
      ),
    ).toEqual([]);
    for (const access of ['read', 'read_write']) {
      expect(
        diagnosticsOf(
          FS(
            `declare const dst: texture_storage_2d<"bgra8unorm", "${access}">`,
            '  const v: vec4 = textureLoad(dst, vec2i(0, 0))\n  return v',
          ),
        ),
      ).not.toEqual([]);
    }
    expect(
      diagnosticsOf(
        FS(
          'declare const src: texture_storage_2d<"rgba8unorm", "read">',
          '  const v: vec4 = textureLoad(src, vec2i(0, 0))\n  return v',
        ),
      ),
    ).toEqual([]);
  });
});

describe('every texture shape a GPU compiler rejects is reported in the editor', () => {
  const diagnosticsOf = (body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', `"use typeshade"\n${body}\n`);
    return service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`);
  };
  const VS_HEAD = 'interface Clip { pos: builtin<"position"> }\n@vertex\n';

  const rejectedByTint: Readonly<
    Record<string, { readonly src: string; readonly from: readonly string[] }>
  > = {
    'textureSample(texture_cube_array) in a vertex entry': {
      from: ['typeshade TS8099'],
      src: `declare const envs: texture_cube_array<f32>
declare const smp: sampler
${VS_HEAD}export function vs(i: builtin<"vertex_index">): Clip {
  return { pos: textureSample(envs, smp, vec3(0., 0., 1.), 0) }
}`,
    },
    'textureStore in a vertex entry': {
      from: ['typeshade TS8099'],
      src: `declare const dst: texture_storage_2d<"rgba8unorm", "write">
${VS_HEAD}export function vs(i: builtin<"vertex_index">): Clip {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.))
  return { pos: vec4(0., 0., 0., 1.) }
}`,
    },
    'textureSampleLevel with an i32 level': {
      from: ['typeshade TS8041'],
      src: `declare const t: texture_2d<f32>
declare const s: sampler
@fragment export function fs(p: builtin<"position">): vec4 {
  const l: i32 = 2
  return textureSampleLevel(t, s, p.xy, l)
}`,
    },
    'textureLoad with a vec3 coordinate on a 2d storage texture': {
      from: ['typescript 2345', 'typeshade TS8041'],
      src: `declare const src: texture_storage_2d<"r32float", "read">
declare const out: storage<array<vec4>, "read_write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = textureLoad(src, vec3i(0, 0, 0))
}`,
    },
    'textureSampleCompare with an i32 depth_ref': {
      from: ['typeshade TS8041'],
      src: `declare const sh: texture_depth_2d
declare const cs2: sampler_comparison
@fragment export function fs(p: builtin<"position">): vec4 {
  const r: i32 = 1
  return vec4(textureSampleCompare(sh, cs2, p.xy, r))
}`,
    },
    'atomicAdd in a vertex entry': {
      from: ['typeshade TS8099'],
      src: `declare const total: storage<atomic<u32>, "read_write">
${VS_HEAD}export function vs(i: builtin<"vertex_index">): Clip {
  const n = atomicAdd(total, 1)
  return { pos: vec4(f32(n), 0., 0., 1.) }
}`,
    },
  };
  for (const [name, row] of Object.entries(rejectedByTint)) {
    it(`${name}: reported, because Tint reports it too`, () => {
      const got = diagnosticsOf(row.src);
      for (const prefix of row.from) {
        expect(
          got.some((d) => d.startsWith(prefix)),
          `${prefix} should answer:\n${row.src}\ngot: ${JSON.stringify(got)}`,
        ).toBe(true);
      }
    });
  }

  it('a literal layer on a storage array texture stays clean, in both layers', () => {
    expect(
      diagnosticsOf(`declare const dstArr: texture_storage_2d_array<"rgba8unorm", "write">
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dstArr, vec2i(0, 0), 0, vec4(1., 0., 0., 1.))
}`),
    ).toEqual([]);
  });
});
