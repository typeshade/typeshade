// Verifies: Rule 8.23.
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { hostFace } from '../host-face.js';

const refusal = (what: string): string =>
  `"t" ${what} as a parameter of the kernel function "f" is not supported yet (Rule 8.23): a call of it can run on the CPU, which holds 2D textures only. Use it in a @compute entry, through a "declare const" binding.`;

const ARRAY = refusal('is a texture_storage_2d_array, and a storage texture array');
const LINE = refusal('is a texture_1d, and a 1D texture');

const kernel = (type: string, body: string): string => `"use typeshade";
export function f(t: ${type}, xs: array<f32>): void {
  for (let i: u32 = 0; i < xs.length; i++) {
    ${body}
  }
}
`;

const REFUSED = {
  'a store into a storage array': [
    kernel(
      'texture_storage_2d_array<"rgba32float", "write">',
      'textureStore(t, vec2u(i, 0), 0, vec4(xs[i]));\n    xs[i] = 9.;',
    ),
    ARRAY,
  ],
  'a load of a storage array': [
    kernel(
      'texture_storage_2d_array<"rgba32float", "read">',
      'xs[i] = textureLoad(t, vec2u(i, 0), 1).x;',
    ),
    ARRAY,
  ],
  'a load of a 1D texture': [kernel('texture_1d<f32>', 'xs[i] = textureLoad(t, i, 0).x;'), LINE],
  'the size of a 1D texture': [
    kernel('texture_1d<f32>', 'xs[i] = f32(textureDimensions(t));'),
    LINE,
  ],
} as const;

describe('a texture parameter a kernel function cannot take yet (#3349, Rule 8.23)', () => {
  for (const [shape, [source, message]] of Object.entries(REFUSED))
    it(`is refused in both halves and has no host call: ${shape}`, () => {
      bothRefuse(source, 'TS8099', message);
      expect(hostFace(source, { fileName: 'a.shade.ts' }).exports).toBeUndefined();
    });

  it('leaves a 2D storage texture and a texture_2d<f32> beside an array', () => {
    bothTake(
      kernel(
        'texture_storage_2d<"rgba32float", "write">',
        'textureStore(t, vec2u(i % 4, i / 4), vec4(xs[i]));\n    xs[i] = 9.;',
      ),
    );
    bothTake(kernel('texture_2d<f32>', 'xs[i] = textureLoad(t, vec2u(i % 4, i / 4), 0).x;'));
  });

  it('leaves a compute entry that binds a storage texture array', () => {
    bothTake(`"use typeshade";
declare const t: texture_storage_2d_array<"rgba32float", "write">;
@compute([1])
export function main(id: builtin<"global_invocation_id">): void {
  textureStore(t, id.xy, 0, vec4(1.));
}
`);
  });
});
