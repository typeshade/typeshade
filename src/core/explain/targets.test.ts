import { describe, expect, it } from 'bun:test';
import { explained } from '../../testing/explained.js';
import { PASS_PROGRAM_NOT_REPORTED } from './targets.js';

const reportsOf = (source: string) =>
  explained(source).entries.map(({ decl, wgsl, glsl }) => [
    decl.name,
    ...[wgsl, glsl].map((t) =>
      'refused' in t ? t.refused : 'notReported' in t ? t.notReported : 'numbers',
    ),
  ]);

const SAMPLED = `"use typeshade";
class VsOut { pos: builtin<"position">; }
declare const t: texture_2d<f32>;
declare const s: sampler;
declare const z: sampler;
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  const v = new VsOut();
  v.pos = vec4(textureSampleLevel(t, s, vec2(f32(i)), 0).x);
  return v;
}
`;

describe('the program of each target', () => {
  it('counts a program whose names both the plan and a made function change', () => {
    const [fs] = reportsOf(`"use typeshade";
const df64_add: f32 = 2;
function max(a: f32, b: f32): f32 { return a; }
@fragment
export function fs(a: location<0, f32>): location<0, vec4> {
  const y = f64(a);
  return vec4(f32(y + y) * df64_add + max(a, 1.));
}
`);
    expect(fs).toEqual(['fs', 'numbers', 'numbers']);
  });

  it('gives the reason of the entry that GLSL refuses, and numbers for the other entry', () => {
    const [vs, fs] = reportsOf(`"use typeshade";
declare const t: texture_multisampled_2d<f32>;
@vertex
export function vs(i: builtin<"vertex_index">): builtin<"position"> { return vec4(f32(i)); }
@fragment
export function fs(p: builtin<"position">): vec4 { return textureLoad(t, vec2i(p.xy), 0); }
`);
    expect(vs).toEqual(['vs', 'numbers', 'numbers']);
    expect(fs!.slice(0, 2)).toEqual(['fs', 'numbers']);
    expect(fs![2]).toContain('msaaTextureLoad');
  });

  it('reports each of two fragment entries, which GLSL holds in two programs', () => {
    const entry = (name: string): string =>
      `@fragment\nexport function ${name}(): vec4 { return vec4(1.); }\n`;
    expect(reportsOf(`"use typeshade";\n${entry('a')}${entry('b')}`)).toEqual([
      ['a', 'numbers', 'numbers'],
      ['b', 'numbers', 'numbers'],
    ]);
  });

  it('refuses both stages when one texture has a sampler of its own in each', () => {
    const rows = reportsOf(`${SAMPLED}
@fragment
export function fs(p: builtin<"position">): vec4 { return textureSampleLevel(t, z, p.xy, 0); }
`);
    for (const [, wgsl, glsl] of rows) {
      expect(wgsl).toBe('numbers');
      expect(glsl).toContain('samples "t" with "s" and "z"');
    }
  });

  it('says that the WebGL2 pass program of a compute entry is not reported yet', () => {
    expect(
      reportsOf(`"use typeshade";
declare const xs: storage<f32[], "read_write">;
@compute([64])
export function cs(id: builtin<"global_invocation_id">): void { xs[id.x] = f32(id.x); }
`),
    ).toEqual([['cs', 'numbers', PASS_PROGRAM_NOT_REPORTED]]);
  });

  it('gives the reason of a compute entry that has no WebGL2 pass program', () => {
    const [cs] = reportsOf(`"use typeshade";
declare const a: storage<f32[], "read_write">;
declare const t: texture_multisampled_2d<f32>;
@compute([64])
export function cs(id: builtin<"global_invocation_id">): void { a[id.x] = textureLoad(t, vec2i(0), 0).x; }
`);
    expect(cs!.slice(0, 2)).toEqual(['cs', 'numbers']);
    expect(cs![2]).not.toBe(PASS_PROGRAM_NOT_REPORTED);
    expect(cs![2]).not.toBe('numbers');
  });
});
