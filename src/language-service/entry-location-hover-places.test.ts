// Verifies: Rule 6.6 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { reflect } from '../core/reflect.js';
import {
  compiled,
  codesOf,
  hover,
  bare,
  withLine,
  reflected,
} from './entry-location-hover-fixtures.js';

describe('the hover shows the location of a user-defined input or output (change 0135)', () => {
  it('a vertex attribute: a bare parameter and a field, numbered across the entry', () => {
    const source = `"use typeshade";
interface VsIn {
  position: vec3;
  uv: location<0, vec2>;
}
@vertex
export function vs(v: VsIn, w: f32): vec4 {
  return vec4(v.position, w + v.uv.x);
}
`;
    expect(codesOf(source)).toEqual([]);
    expect(compiled(source).wgsl).toContain('fn vs(v: VsIn, @location(2) w: f32)');
    expect(reflect(compiled(source).module).vertex?.attributes).toEqual([
      expect.objectContaining({ name: 'position', location: 1 }),
      expect.objectContaining({ name: 'uv', location: 0 }),
      expect.objectContaining({ name: 'w', location: 2 }),
    ]);
    expect(hover(source, 'position:')).toBe(
      withLine('(property) VsIn.position: vec3<f32>', 'vertex attribute at @location(1)'),
    );
    expect(hover(source, 'uv:')).toBe(
      withLine('(property) VsIn.uv: vec2<f32>', 'vertex attribute at @location(0)'),
    );
    expect(hover(source, 'w:')).toBe(
      withLine('(parameter) w: f32', 'vertex attribute at @location(2)'),
    );
    expect(hover(source, 'w +')).toBe(
      withLine('(parameter) w: f32', 'vertex attribute at @location(2)'),
    );
    expect(hover(source, 'vs(')).toBe(bare('function vs(v: VsIn, w: f32): vec4<f32>'));
  });
  it('a fragment input takes the location of its name: a bare parameter and a field', () => {
    const source = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  n: vec3;
  uv: vec2;
}
interface FsIn {
  uv: vec2;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), n: vec3(0., 0., 1.), uv: vec2(f32(i), 0.) };
}
@fragment
export function fs(v: FsIn, n: vec3): vec4 {
  return vec4(n, v.uv.x);
}
`;
    expect(codesOf(source)).toEqual([]);
    expect(reflected(source, 'vs', 'outputs', 'uv')).toBe(1);
    expect(reflected(source, 'fs', 'inputs', 'uv')).toBe(1);
    expect(reflected(source, 'fs', 'inputs', 'n')).toBe(0);
    expect(hover(source, 'uv: vec2;\n}\n@')).toBe(
      withLine('(property) FsIn.uv: vec2<f32>', 'value between stages at @location(1)'),
    );
    expect(hover(source, 'n: vec3)')).toBe(
      withLine('(parameter) n: vec3<f32>', 'value between stages at @location(0)'),
    );
  });
  it('a struct that no entry uses: nothing about a location, unless the field writes one', () => {
    const source = `"use typeshade";
interface Pair {
  a: vec2;
  b: location<3, vec2>;
}
function sum(p: Pair, k: f32): f32 {
  return p.a.x + p.b.x + k;
}
@fragment
export function fs(): vec4 {
  const p: Pair = { a: vec2(1., 0.), b: vec2(0., 1.) };
  return vec4(sum(p, 1.), 0., 0., 1.);
}
`;
    expect(codesOf(source)).toEqual([]);
    for (const e of reflect(compiled(source).module).entries)
      expect([...e.io.inputs, ...e.io.outputs].map((f) => f.name)).toEqual(['_ret']);
    expect(hover(source, 'a:')).toBe(bare('(property) Pair.a: vec2<f32>'));
    expect(hover(source, 'p.a', 2)).toBe(bare('(property) Pair.a: vec2<f32>'));
    expect(compiled(source).wgsl).toContain('  @location(3) b: vec2<f32>,');
    expect(hover(source, 'b:')).toBe(
      withLine('(property) Pair.b: vec2<f32>', 'user-defined input or output at @location(3)'),
    );
    expect(hover(source, 'p.b', 2)).toBe(
      withLine('(property) Pair.b: vec2<f32>', 'user-defined input or output at @location(3)'),
    );
    expect(hover(source, 'k:')).toBe(bare('(parameter) k: f32'));
  });
  it('a fragment input no vertex result names (TS8010): the hover invents no number', () => {
    const source = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}
interface FsIn {
  n: vec3;
  uv: vec2;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(i), 0.) };
}
@fragment
export function fs(v: FsIn, q: f32): vec4 {
  return vec4(v.n, v.uv.x + q);
}
`;
    expect(compiled(source).diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      'TS8010 "FsIn.n" has no location and the vertex results give "n" none: write location<n, T> on it.',
      'TS8010 "q" has no location and the vertex results give "q" none: write location<n, T> on it.',
    ]);
    expect(reflected(source, 'fs', 'inputs', 'n')).toBeUndefined();
    expect(reflected(source, 'fs', 'inputs', 'q')).toBeUndefined();
    expect(hover(source, 'n:')).toBe(bare('(property) FsIn.n: vec3<f32>'));
    expect(hover(source, 'v.n', 2)).toBe(bare('(property) FsIn.n: vec3<f32>'));
    expect(hover(source, 'q:')).toBe(bare('(parameter) q: f32'));
    expect(reflected(source, 'fs', 'inputs', 'uv')).toBe(0);
    expect(hover(source, 'uv: vec2;\n}\n@')).toBe(
      withLine('(property) FsIn.uv: vec2<f32>', 'value between stages at @location(0)'),
    );
  });
  it('a field two places number differently (TS8010): the hover invents no number', () => {
    const source = `"use typeshade";
interface S {
  a: vec2;
}
@vertex
export function v1(p: f32, s: S): vec4 {
  return vec4(s.a, p, 1.);
}
@vertex
export function v2(s: S): vec4 {
  return vec4(s.a, 0., 1.);
}
`;
    expect(compiled(source).diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      'TS8010 "S.a" has no location and its uses give it 1 as an input of "v1" and 0 as an input of "v2": write location<n, T> on it.',
    ]);
    expect(reflected(source, 'v1', 'inputs', 'a')).toBeUndefined();
    expect(reflected(source, 'v2', 'inputs', 'a')).toBeUndefined();
    expect(hover(source, 'a:')).toBe(bare('(property) S.a: vec2<f32>'));
    expect(hover(source, 's.a', 2)).toBe(bare('(property) S.a: vec2<f32>'));
    expect(reflected(source, 'v1', 'inputs', 'p')).toBe(0);
    expect(hover(source, 'p:')).toBe(
      withLine('(parameter) p: f32', 'vertex attribute at @location(0)'),
    );
  });
  it('a struct in two places says both', () => {
    const source = `"use typeshade";
interface V {
  p: vec4;
}
@fragment
export function fs(v: V): V {
  return { p: v.p };
}
@vertex
export function vs(i: builtin<"vertex_index">): vec4 {
  return vec4(f32(i), 0., 0., 1.);
}
`;
    expect(compiled(source).diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      'TS8010 V.p reads @location(0), which "vs" does not produce.',
    ]);
    expect(reflected(source, 'fs', 'outputs', 'p')).toBe(0);
    expect(hover(source, 'p:')).toBe(
      withLine(
        '(property) V.p: vec4<f32>',
        'value between stages and render target at @location(0)',
      ),
    );

    const shared = `"use typeshade";
interface V {
  p: vec4;
}
interface Out {
  pos: builtin<"position">;
  p: vec4;
}
@vertex
export function vs(a: V): Out {
  return { pos: a.p, p: a.p };
}
@fragment
export function fs(v: V): vec4 {
  return v.p;
}
`;
    expect(codesOf(shared)).toEqual([]);
    expect(reflected(shared, 'vs', 'inputs', 'p')).toBe(0);
    expect(reflected(shared, 'fs', 'inputs', 'p')).toBe(0);
    expect(hover(shared, 'p:')).toBe(
      withLine(
        '(property) V.p: vec4<f32>',
        'vertex attribute and value between stages at @location(0)',
      ),
    );
  });
});
