import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const SOURCE = `"use typeshade";
declare const target: texture_storage_2d<"rgba8unorm", "write">;
declare const layers: texture_storage_2d_array<"rgba8unorm", "write">;
let shared: workgroup<f32>;
@compute([1]) export function main(): void {
  const size = textureDimensions(target);
  const count = textureNumLayers(layers);
  const value = workgroupUniformLoad(shared);
  const turned = transpose(mat2x3());
  const scale = determinant(mat3x3());
  const bits = bitcast<u32>(value);
  const columns = mat2(vec2(), vec2());
  const cells = mat3(1., 0., 0., 0., 1., 0., 0., 0., 1.);
  const same = mat4(mat4x4());
  const picked = select(mat2x2(), mat2x2(), true);
}
`;

const namedBySpecification = (hover: string): string[] =>
  [...hover.replace(/\s+/g, ' ').matchAll(/WGSL names it `(\w+)`\./g)].map((m) => m[1]!);

describe('the parameter names of the specification in a hover (Rule 12.7)', () => {
  const halves = bothTake(SOURCE);

  it.each([
    ['textureDimensions(', ['t']],
    ['textureNumLayers(', ['t']],
    ['workgroupUniformLoad(', ['p']],
    ['transpose(', ['e']],
    ['determinant(', ['e']],
    ['mat2(', ['v1', 'v2']],
    ['mat3(', ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9']],
    ['mat4(', ['e']],
    ['select(', ['f', 't']],
  ])('gives them at %s', (needle, names) => {
    expect(namedBySpecification(halves.hover(needle)!)).toEqual(names);
  });
});
