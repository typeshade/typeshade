import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE = `"use typeshade";
declare const tex: texture_2d<f32>;
declare const atlas: texture_2d_array<f32>;
declare const smp: sampler;
declare const out: texture_storage_2d<"rgba8unorm", "write">;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const lit = textureSampleLevel(atlas, smp, uv, 1, 0.5);
  const texel = textureLoad(tex, vec2i(0, 0), 0);
  const size = textureDimensions(tex);
  return lit + texel + vec4(f32(size.x));
}
@compute([1]) export function cs(): void {
  textureStore(out, vec2u(0, 0), vec4(1., 0., 0., 1.));
}
`;

const halves = bothTake(SOURCE);
const service = createTypeshadeLanguageService();
service.openDocument('a.shade.ts', SOURCE);

const tagLines = (hover: string | undefined): string[] =>
  (hover ?? '').split('\n\n').filter((section) => /^\*@(param|returns)\*/.test(section));

const helpAt = (needle: string) =>
  service.getSignatureHelp(
    'a.shade.ts',
    service.positionAt('a.shade.ts', SOURCE.indexOf(needle) + needle.length),
  );

describe('the hover and signature help of a call of a texture function', () => {
  it('shows the parameter and result texts of the form of textureSampleLevel on an array texture', () => {
    expect(tagLines(halves.hover('textureSampleLevel(atlas'))).toEqual([
      '*@param* `texture` — The 2D array float texture to sample. WGSL names it `t`.',
      '*@param* `sampler` — The sampler that sets the filtering and the address mode. WGSL names it `s`.',
      '*@param* `coords` — The normalized texture coordinate, a `vec2`. 0 to 1 spans the texture. The address mode of the sampler handles values outside that range.',
      '*@param* `array_index` — The zero-based layer to read, a whole number.',
      '*@param* `level` — The mip level to sample, an `f32`. With a linear mipmap filter, a fraction blends two levels.',
      '*@returns* — The filtered texel as a `vec4`: red, green, blue and alpha.',
    ]);
  });

  it('shows the texts of the form of textureLoad', () => {
    expect(tagLines(halves.hover('textureLoad(tex'))).toEqual([
      '*@param* `texture` — The 2D texture to read. Its element type picks the result type. WGSL names it `t`.',
      '*@param* `coords` — The texel position, a `vec2i` or `vec2u`, zero-based, counted in whole texels.',
      '*@param* `level` — The mip level to read, an `i32` or `u32`. Level 0 is the largest.',
      '*@returns* — The texel at `coords` as a `vec4`, `vec4i` or `vec4u`, by the element type `E`.',
    ]);
  });

  it('shows the texts of textureStore, which returns nothing', () => {
    expect(tagLines(halves.hover('textureStore(out'))).toEqual([
      '*@param* `texture` — The storage texture to write. It is bound with the access mode `"write"` or `"read_write"`. WGSL names it `t`.',
      '*@param* `coords` — The texel position, a `vec2i` or `vec2u`, zero-based, counted in whole texels.',
      '*@param* `value` — The texel to store. Its type follows the format `F`: `vec4u` for a `"…uint"` format, `vec4i` for a `"…sint"` format, else `vec4`.',
    ]);
  });

  it('gives signature help the text of the parameter at the cursor', () => {
    const help = helpAt('textureSampleLevel(atlas, smp, uv, 1, ');
    const item = help?.signatures[help.activeSignature ?? 0];
    expect(help?.activeParameter).toBe(4);
    expect(item?.label).toBe(
      'textureSampleLevel(texture: texture_2d_array<f32>, sampler: sampler, coords: vec2, array_index: i32, level: f32): vec4',
    );
    expect(item?.parameters.map((p) => p.documentation)).toEqual([
      'The 2D array float texture to sample. WGSL names it `t`.',
      'The sampler that sets the filtering and the address mode. WGSL names it `s`.',
      'The normalized texture coordinate, a `vec2`. 0 to 1 spans the texture. The address mode of the sampler handles values outside that range.',
      'The zero-based layer to read, a whole number.',
      'The mip level to sample, an `f32`. With a linear mipmap filter, a fraction blends two levels.',
    ]);
  });
});
