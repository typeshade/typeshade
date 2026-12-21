// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { resolveInputs } from '../../gl-compute/inputs.js';
import { buildGlCompute } from '../gl-compute.js';

const gl = { getParameter: () => 16 } as unknown as WebGL2RenderingContext;
const texture = {} as WebGLTexture;

const sizeSource = (n: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
declare const ${n}: uniform<f32>;
declare const img: texture_storage_2d<"r32float", "write">;
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  textureStore(img, vec2<i32>(i32(gid.x), 0), vec4(${n}));
  out[gid.x] = ${n};
}
`;

const textureSource = (n: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
declare const ${n}: texture_2d<f32>;
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = textureLoad(${n}, vec2<i32>(i32(gid.x), 0), 0).x;
}
`;

const storageTextureSource = (n: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
declare const ${n}: texture_storage_2d<"r32float", "write">;
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  textureStore(${n}, vec2<i32>(i32(gid.x), 0), vec4(1.));
  out[gid.x] = 2.;
}
`;

const samplerSource = (n: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
declare const t: texture_2d<f32>;
declare const ${n}: sampler;
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = textureSampleLevel(t, ${n}, vec2(0.5, 0.5), 0.).x;
}
`;

const countOf = (glsl: string, name: string): number =>
  [...glsl.matchAll(new RegExp(`^uniform [\\w ]+ ${name};`, 'gmu'))].length;

describe('the record of the pass program keeps the authored name of a binding (#2141)', () => {
  it('_phx_size0 as a uniform beside a storage texture takes a record key of its own', () => {
    const { result } = bothTake(sizeSource('_phx_size0'));
    const program = buildGlCompute(result.module, 'main');
    const names = program.uniforms.map((u) => u.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('_phx_size0');
    const image = program.storageTextures![0]!;
    expect(image.size).not.toBe('_phx_size0');
    expect(names).toContain(image.size);
    const input = resolveInputs(
      gl,
      program,
      {
        workgroups: [1, 1, 1],
        memory: { out: new Uint32Array(8), img: new Uint32Array(0) },
        uniforms: { _phx_size0: 7 },
        storageTextures: { img: { texture, width: 4, height: 2 } },
      },
      1,
    );
    expect(input.uniformValues['_phx_size0']).toBe(7);
    expect(input.uniformValues[image.size]).toEqual({ s: [4, 2, 1, 0] });
    expect(program.uniforms.map((u) => input.uniformValues[u.name])).toEqual(
      expect.arrayContaining([7, { s: [4, 2, 1, 0] }]),
    );
  });

  it('keeps the key of the size uniform when no uniform takes its name', () => {
    const { result } = bothTake(sizeSource('amount'));
    const program = buildGlCompute(result.module, 'main');
    expect(program.storageTextures![0]!.size).toBe('_phx_size0');
    expect(program.uniforms.map((u) => u.name)).toEqual(['amount', '_phx_size0']);
  });

  for (const name of ['_phx_rec', '_phx_tex0', '_phx_inv', '_phx_mem0', '_PhCtl']) {
    it(`${name} as a sampled texture is declared once and bound by its authored name`, () => {
      const { result } = bothTake(textureSource(name));
      const program = buildGlCompute(result.module, 'main');
      expect(program.textures!.map((t) => t.name)).toEqual([name]);
      expect(countOf(program.vertex, '_phx_tex0')).toBe(1);
      expect(countOf(program.vertex, '_phx_rec')).toBe(1);
      expect(program.vertex).not.toMatch(/uniform sampler2D _phx_rec/u);
      const input = resolveInputs(
        gl,
        program,
        {
          workgroups: [1, 1, 1],
          memory: { out: new Uint32Array(8) },
          textures: { [name]: { texture } },
        },
        1,
      );
      expect(input.sampled).toHaveLength(1);
    });
  }

  it('_phx_rec as a storage texture keeps its authored name in the record', () => {
    const { result } = bothTake(storageTextureSource('_phx_rec'));
    const program = buildGlCompute(result.module, 'main');
    expect(program.storageTextures!.map((t) => t.name)).toEqual(['_phx_rec']);
    expect(program.roots.map((r) => r.name)).toEqual(['out', '_phx_rec']);
    expect(countOf(program.vertex, '_phx_rec')).toBe(1);
    const input = resolveInputs(
      gl,
      program,
      {
        workgroups: [1, 1, 1],
        memory: { out: new Uint32Array(8) },
        storageTextures: { _phx_rec: { texture, width: 4, height: 2 } },
      },
      1,
    );
    expect(input.images.map((t) => t.root)).toEqual([1]);
  });

  it('_phx_tex0 as a sampler keeps its authored name in the record', () => {
    const { result } = bothTake(samplerSource('_phx_tex0'));
    const program = buildGlCompute(result.module, 'main');
    expect(program.textures!.map((t) => [t.name, t.sampler])).toEqual([['t', '_phx_tex0']]);
    expect(countOf(program.vertex, '_phx_tex0')).toBe(1);
  });

  it('_phx_size0 as a storage buffer beside a storage texture takes a record key of its own', () => {
    const { result } = bothTake(`"use typeshade";
declare const _phx_size0: storage<array<f32>, "read_write">;
declare const img: texture_storage_2d<"r32float", "write">;
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  textureStore(img, vec2<i32>(i32(gid.x), 0), vec4(1.));
  _phx_size0[gid.x] = 2.;
}
`);
    const program = buildGlCompute(result.module, 'main');
    const image = program.storageTextures![0]!;
    expect(image.size).not.toBe('_phx_size0');
    expect(program.uniforms.map((u) => u.name)).toEqual([image.size]);
    expect(program.roots.map((r) => r.name)).toContain('_phx_size0');
    expect(program.vertex).toMatch(/_PhSize0 \{[^}]*\} /u);
    expect(program.vertex).toContain(`${image.size}.s`);
    const input = resolveInputs(
      gl,
      program,
      {
        workgroups: [1, 1, 1],
        memory: { _phx_size0: new Uint32Array(8) },
        storageTextures: { img: { texture, width: 4, height: 2 } },
      },
      1,
    );
    expect(input.uniformValues[image.size]).toEqual({ s: [4, 2, 1, 0] });
  });

  it('textures _PhSize0 and _phx_inv in one program are declared once and keep their names', () => {
    const { result } = bothTake(`"use typeshade";
declare const out: storage<array<f32>, "read_write">;
declare const _PhSize0: texture_2d<f32>;
declare const _phx_inv: texture_2d<f32>;
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = textureLoad(_PhSize0, vec2<i32>(i32(gid.x), 0), 0).x + textureLoad(_phx_inv, vec2<i32>(0, 0), 0).x;
}
`);
    const program = buildGlCompute(result.module, 'main');
    expect(program.textures!.map((t) => t.name)).toEqual(['_PhSize0', '_phx_inv']);
    expect(countOf(program.vertex, '_phx_inv')).toBe(1);
    expect(countOf(program.vertex, '_phx_tex0')).toBe(1);
    expect(countOf(program.vertex, '_phx_tex1')).toBe(1);
  });
});
