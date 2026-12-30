import { describe, expect, it } from 'bun:test';
import { programsIn, standIn } from './driver-fixtures.js';

const run = (body: string) =>
  standIn(['explain', '--driver', 'fxc', 'a.shade.ts'], {
    '/p/a.shade.ts': `"use typeshade";\n${body}`,
  });

const rowsOf = (out: string) =>
  [...out.matchAll(/^(\w+), @\w+, line \d+\n\n((?: {2}driver.*|(?: {4}.*))\n(?: {4}.*\n)*)/gm)].map(
    ([, name, text]) => `${name!}: ${text!.replace(/ +/g, ' ').trim()}`,
  );

const heads = (out: string) => rowsOf(out).map((row) => row.split('\n')[0]!);

const UV = `interface Uv { position: builtin<"position">; uv: location<0, vec2>; }
interface Color { position: builtin<"position">; color: location<0, vec3>; }
@vertex export function plain(): builtin<"position"> { return vec4(0.); }
@vertex export function withUv(c: location<0, vec2>): Uv { return { position: vec4(c, 0., 1.), uv: c }; }
@vertex export function withColor(c: location<0, vec2>): Color { return { position: vec4(c, 0., 1.), color: vec3(1.) }; }
`;

describe('the pairs that are linked (change 0232, rules 13 to 15)', () => {
  it('takes the first vertex entry that writes each input, and counts a vertex entry once', () => {
    const ran = run(`${UV}
@fragment export function a(v: Uv): vec4 { return vec4(v.uv, 0., 1.); }
@fragment export function b(v: Uv): vec4 { return vec4(0., v.uv, 1.); }
@fragment export function none(): vec4 { return vec4(1.); }
`);
    expect(heads(ran.out)).toEqual([
      'plain: driver compiler: FXC, linked with the fragment entry "none"',
      'withUv: driver compiler: FXC, linked with the fragment entry "a"',
      'withColor: driver compiler: FXC, linked with the fragment entry "none"',
      'a: driver compiler: FXC, linked with the vertex entry "withUv"',
      'b: driver compiler: FXC, linked with the vertex entry "withUv"',
      'none: driver compiler: FXC, linked with the vertex entry "plain"',
    ]);
    expect(ran.pages).toHaveLength(1);
    expect(programsIn(ran.pages[0]!)).toHaveLength(4);
    expect(ran.err.match(/counting/g)).toHaveLength(6);
    const linkTimes = rowsOf(ran.out).map((row) => row.includes('link time'));
    expect(linkTimes).toEqual([false, false, true, true, true, true]);
  });

  it('says that no vertex entry fits, for a name, a type and a location', () => {
    const ran = run(`${UV}
@fragment export function name(other: location<0, vec2>): vec4 { return vec4(other, 0., 1.); }
@fragment export function type(uv: location<0, vec3>): vec4 { return vec4(uv, 1.); }
@fragment export function place(uv: location<1, vec2>): vec4 { return vec4(uv, 0., 1.); }
`);
    const why = (input: string) =>
      'driver compiler: FXC, no number: no @vertex entry of the file writes each input that ' +
      `this entry reads, with the same location, type and name: ${input}`;
    expect(heads(ran.out).slice(3)).toEqual([
      `name: ${why('"other" (location 0)')}`,
      `type: ${why('"uv" (location 0)')}`,
      `place: ${why('"uv" (location 1)')}`,
    ]);
    expect(heads(ran.out).slice(0, 3)).toEqual(
      ['plain', 'withUv', 'withColor'].map(
        (name) =>
          `${name}: driver compiler: FXC, linked with a fragment shader that reads each output`,
      ),
    );
  });

  it('asks nothing of an input that the fragment entry does not read', () => {
    const ran = run(`${UV}
@fragment export function fs(extra: location<3, vec2>): vec4 { return vec4(1.); }
`);
    expect(heads(ran.out)[3]).toBe(
      'fs: driver compiler: FXC, linked with the vertex entry "plain"',
    );
  });

  it('reads each output of a vertex entry that is alone', () => {
    const ran = run(`interface Out {
  position: builtin<"position">;
  uv: location<0, vec2>;
  id: location<1, u32>;
  n: location<2, vec3i>;
  d: location<3, f32>;
}
@vertex export function vs(i: builtin<"vertex_index">): Out {
  return { position: vec4(1.), uv: vec2(2.), id: i, n: vec3i(1), d: 1. };
}
`);
    expect(rowsOf(ran.out)).toEqual([
      `vs: driver compiler: FXC, linked with a fragment shader that reads each output
 link time on this machine 41.8 s (Edge 159.0.4402.78, NVIDIA GeForce RTX 2080, Direct3D 11)
 instruction slots 14900 (d3dcompiler_47.dll 10.0.28000.2270, vs_5_0)`,
    ]);
    expect(programsIn(ran.pages[0]!)[0]!.fragment).toMatchInlineSnapshot(`
      "#version 300 es
      precision highp float;
      precision highp int;
      in vec2 uv;
      flat in uint id;
      flat in ivec3 n;
      in float d;
      out vec4 standin0;
      void main() {
        standin0 = vec4(0.0 + float(uv.x) + float(uv.y) + float(id) + float(n.x) + float(n.y) + float(n.z) + float(d));
      }
      "
    `);
  });

  it('gives every vertex and fragment entry a row', () => {
    const ran = run(`${UV}
declare const t: texture_multisampled_2d<f32>;
@vertex export function bad(): builtin<"position"> { return textureLoad(t, vec2i(0), 0); }
@fragment export function worse(p: builtin<"position">): vec4 { return textureLoad(t, vec2i(p.xy), 0); }
@fragment export function good(): vec4 { return vec4(1.); }
`);
    expect(heads(ran.out)).toEqual([
      'plain: driver compiler: FXC, linked with the fragment entry "good"',
      'withUv: driver compiler: FXC, linked with the fragment entry "good"',
      'withColor: driver compiler: FXC, linked with the fragment entry "good"',
      'bad: driver compiler: FXC, no number: GLSL cannot hold this entry',
      'worse: driver compiler: FXC, no number: GLSL cannot hold this entry',
      'good: driver compiler: FXC, linked with the vertex entry "plain"',
    ]);
  });
});
