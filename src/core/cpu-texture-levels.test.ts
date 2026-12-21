import { describe, expect, it } from 'bun:test';
import { CpuTexture, cpuTextureCall } from './cpu-texture.js';
import { compile } from '../compiler/ts/compile.js';
import { compileModule } from './oracle.js';
import { compileModuleJs } from './cpu-codegen.js';
import { bothRefuse, bothTake } from '../testing/both-halves.js';

const head = `"use typeshade";\ndeclare const t: texture_2d<f32>;\n`;

function pyramid(): CpuTexture {
  const t = new CpuTexture(4, 4, 'r32float', undefined, 3);
  t.texels.set([...Array(16).fill(1), ...Array(4).fill(2), 3]);
  return t;
}

describe('a CPU texture with mip levels', () => {
  it('gives each level its own texels and its own size', () => {
    const t = pyramid();
    expect(t.levels).toBe(3);
    expect(cpuTextureCall('textureLoad', [t as never, [3, 3], 0])).toEqual([1, 0, 0, 1]);
    expect(cpuTextureCall('textureLoad', [t as never, [1, 1], 1])).toEqual([2, 0, 0, 1]);
    expect(cpuTextureCall('textureLoad', [t as never, [0, 0], 2])).toEqual([3, 0, 0, 1]);
    expect(cpuTextureCall('textureDimensions', [t as never])).toEqual([4, 4]);
    expect(cpuTextureCall('textureDimensions', [t as never, 1])).toEqual([2, 2]);
    expect(cpuTextureCall('textureDimensions', [t as never, 2])).toEqual([1, 1]);
  });

  it('clamps a coordinate to the level it reads', () => {
    expect(pyramid().load([3, 3], 1)).toEqual([2, 0, 0, 1]);
  });

  it('reads the last level for a level past it', () => {
    const t = pyramid();
    expect(t.load([0, 0], 7)).toEqual([3, 0, 0, 1]);
    expect(t.dimensions(7)).toEqual([1, 1]);
  });

  it('stores into level 0, and reads and writes a level by mipLevel', async () => {
    const t = new CpuTexture(4, 4, 'r32uint', undefined, 3);
    t.store([1, 0], [9, 0, 0, 0]);
    t.write(new Uint32Array([7]), { mipLevel: 2 });
    expect([...t.texels.subarray(0, 2)]).toEqual([0, 9]);
    expect([...new Uint32Array((await t.read({ mipLevel: 2 })).buffer)]).toEqual([7]);
    expect((await t.read({ mipLevel: 1 })).byteLength).toBe(16);
  });

  it('reads level 0 for a negative or NaN level', () => {
    const t = pyramid();
    expect(t.load([0, 0], -1)).toEqual([1, 0, 0, 1]);
    expect(t.load([0, 0], Number.NaN)).toEqual([1, 0, 0, 1]);
    expect(t.dimensions(-3)).toEqual([4, 4]);
    expect(t.dimensions(Number.NaN)).toEqual([4, 4]);
  });

  it('refuses a level count the size cannot have', () => {
    for (const levels of [0, 1.5, 4, Number.NaN])
      expect(() => new CpuTexture(4, 4, 'r32float', undefined, levels)).toThrow(
        /^A 4 x 4 CPU texture has 1 to 3 mip levels; got /,
      );
  });

  it('keeps a texture of one level as it was', () => {
    const t = new CpuTexture(3, 2, 'r32uint');
    expect(t.levels).toBe(1);
    expect(t.texels.length).toBe(6);
    expect(t.dimensions(4)).toEqual([3, 2]);
  });
});

describe('the level forms in both halves', () => {
  it('both take textureDimensions(t, 1) and textureLoad(t, c, 2)', () => {
    bothTake(
      `${head}export function f(): vec4 {
  const d = textureDimensions(t, 1);
  return textureLoad(t, vec2i(i32(d.x), 0), 2);
}\n`,
    );
  });

  it('both refuse a fractional level', () => {
    const source = `${head}export function f(): vec4 { return textureLoad(t, vec2i(0, 0), 1.5); }\n`;
    bothRefuse(
      source,
      'TS8041',
      'A texture mip level must be a whole number of 0 or more, got 1.5. WGSL rejects a fractional or negative one and GLSL ES 3.00 silently rounds it, so the two targets would disagree.',
    );
  });
});

describe('a kernel reads the levels of a CPU texture', () => {
  const source = `"use typeshade";
declare const t: texture_2d<f32>;
export function at(x: i32, y: i32, level: i32): f32 { return textureLoad(t, vec2i(x, y), level).x; }
export function one(): f32 { return textureLoad(t, vec2i(1, 1), 1).x; }
export function two(): f32 { return textureLoad(t, vec2i(0, 0), 2).x; }
export function size(): vec2u { return textureDimensions(t, 1); }
`;
  const result = compile(source, { fileName: 'levels.shade.ts' });

  it('compiles', () => {
    expect(result.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it.each([compileModule, compileModuleJs])('passes the level to the load', (walk) => {
    const cpu = walk(result.module, { precision: 'f32' });
    cpu.setBinding('t', pyramid() as never);
    expect([cpu.fns.one!(), cpu.fns.two!(), cpu.fns.size!()]).toEqual([2, 3, [2, 2]]);
    expect([0, 1, 2].map((l) => cpu.fns.at!(3, 3, l))).toEqual([1, 2, 3]);
  });
});
