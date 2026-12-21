// Verifies: Rule 6.6 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import {
  compiled,
  codesOf,
  hover,
  bare,
  withLine,
  reflected,
} from './entry-location-hover-fixtures.js';

const PROGRAM = (o: {
  uv: string;
  color: string;
  vsResult?: string;
  fsResult?: string;
}): string => `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: ${o.uv};
}
interface Color {
  color: ${o.color};
}
function shade(w: VsOut): f32 {
  return w.uv.x;
}
@vertex
export function vs(i: builtin<"vertex_index">)${o.vsResult ?? ': VsOut'} {
  const x = f32(i32(i) / 2) * 4. - 1.;
  const y = f32(i32(i) % 2) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x, y) };
}
@fragment
export function fs(v: VsOut)${o.fsResult ?? ': Color'} {
  return { color: vec4(v.uv.x, shade(v), 0.2, 1.) };
}
`;

const GIVEN = PROGRAM({ uv: 'vec2', color: 'vec4' });

describe('the hover shows the location of a user-defined input or output (change 0135)', () => {
  it('a field of a vertex result: the location the compiler gave it', () => {
    expect(codesOf(GIVEN)).toEqual([]);
    expect(compiled(GIVEN).wgsl).toContain('  @location(0) uv: vec2<f32>,');
    expect(reflected(GIVEN, 'vs', 'outputs', 'uv')).toBe(0);
    expect(hover(GIVEN, 'uv:')).toBe(
      withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(0)'),
    );
  });
  it('the same struct as a fragment input: the declaration and a use say one thing', () => {
    expect(reflected(GIVEN, 'fs', 'inputs', 'uv')).toBe(0);
    const expected = withLine(
      '(property) VsOut.uv: vec2<f32>',
      'value between stages at @location(0)',
    );
    expect(hover(GIVEN, 'uv:')).toBe(expected);
    expect(hover(GIVEN, 'v.uv', 2)).toBe(expected);
    expect(hover(GIVEN, 'uv: vec2(x')).toBe(expected);
  });
  it('a helper that reads the struct shows the field as the entries have it', () => {
    expect(hover(GIVEN, 'w.uv', 2)).toBe(
      withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(0)'),
    );
    expect(hover(GIVEN, 'w:')).toBe(bare('(parameter) w: VsOut'));
  });
  it('a field of a fragment result: a render target', () => {
    expect(compiled(GIVEN).wgsl).toContain('  @location(0) color: vec4<f32>,');
    expect(reflected(GIVEN, 'fs', 'outputs', 'color')).toBe(0);
    expect(hover(GIVEN, 'color:')).toBe(
      withLine('(property) Color.color: vec4<f32>', 'render target at @location(0)'),
    );
  });
  it('a built-in value keeps its hover', () => {
    expect(reflected(GIVEN, 'vs', 'outputs', 'pos')).toBeUndefined();
    expect(reflected(GIVEN, 'vs', 'inputs', 'i')).toBeUndefined();
    expect(hover(GIVEN, 'pos:')).toBe(bare('(property) VsOut.pos: vec4<f32>'));
    expect(hover(GIVEN, 'i:')).toBe(bare('(parameter) i: u32'));
    expect(hover(GIVEN, 'vs(')).toBe(bare('function vs(i: u32): VsOut'));
    expect(hover(GIVEN, 'fs(')).toBe(bare('function fs(v: VsOut): Color'));
  });
  it('a written location<n, T> is the location, with and without an option', () => {
    const written = PROGRAM({ uv: 'location<2, vec2>', color: 'location<1, vec4>' });
    expect(codesOf(written)).toEqual([]);
    expect(compiled(written).wgsl).toContain('  @location(2) uv: vec2<f32>,');
    expect(reflected(written, 'vs', 'outputs', 'uv')).toBe(2);
    expect(reflected(written, 'fs', 'inputs', 'uv')).toBe(2);
    expect(reflected(written, 'fs', 'outputs', 'color')).toBe(1);
    expect(hover(written, 'uv:')).toBe(
      withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(2)'),
    );
    expect(hover(written, 'v.uv', 2)).toBe(
      withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(2)'),
    );
    expect(hover(written, 'color:')).toBe(
      withLine('(property) Color.color: vec4<f32>', 'render target at @location(1)'),
    );

    const option = PROGRAM({
      uv: 'location<1, vec2, { interpolate: "flat" }>',
      color: 'vec4',
    });
    expect(codesOf(option)).toEqual([]);
    expect(compiled(option).wgsl).toContain('  @location(1) @interpolate(flat) uv: vec2<f32>,');
    expect(reflected(option, 'vs', 'outputs', 'uv')).toBe(1);
    expect(hover(option, 'uv:')).toBe(
      withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(1)'),
    );
  });
  it('a given location fills the place no written one holds (the mixed case)', () => {
    const source = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
  n: location<0, vec3>;
  t: vec2;
}
@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(f32(i), 0.), n: vec3(0., 0., 1.), t: vec2(0., 0.) };
}
@fragment
export function fs(v: VsOut): vec4 {
  return vec4(v.n, v.uv.x + v.t.x);
}
`;
    expect(codesOf(source)).toEqual([]);
    expect(reflected(source, 'vs', 'outputs', 'uv')).toBe(1);
    expect(reflected(source, 'vs', 'outputs', 'n')).toBe(0);
    expect(reflected(source, 'vs', 'outputs', 't')).toBe(2);
    expect(hover(source, 'uv:')).toBe(
      withLine('(property) VsOut.uv: vec2<f32>', 'value between stages at @location(1)'),
    );
    expect(hover(source, 'n:')).toBe(
      withLine('(property) VsOut.n: vec3<f32>', 'value between stages at @location(0)'),
    );
    expect(hover(source, 't:')).toBe(
      withLine('(property) VsOut.t: vec2<f32>', 'value between stages at @location(2)'),
    );
  });
  it('an inferred result takes the same line as a written one (Rule 8.19)', () => {
    const inferred = PROGRAM({ uv: 'vec2', color: 'vec4', vsResult: '', fsResult: '' });
    expect(codesOf(inferred)).toEqual([]);
    expect(reflected(inferred, 'vs', 'outputs', 'uv')).toBe(0);
    expect(reflected(inferred, 'fs', 'outputs', 'color')).toBe(0);
    expect(hover(inferred, 'uv:')).toBe(hover(GIVEN, 'uv:'));
    expect(hover(inferred, 'v.uv', 2)).toBe(hover(GIVEN, 'v.uv', 2));
    expect(hover(inferred, 'color:')).toBe(hover(GIVEN, 'color:'));
  });
  it("a fragment entry's bare result, written or inferred: the render target it returns", () => {
    const source = (result: string): string => `"use typeshade";
@fragment
export function fs()${result} {
  return vec4(1., 0., 0., 1.);
}
`;
    for (const result of [': vec4', '']) {
      const s = source(result);
      expect(codesOf(s)).toEqual([]);
      expect(compiled(s).wgsl).toContain('fn fs() -> @location(0) vec4<f32>');
      expect(reflected(s, 'fs', 'outputs', '_ret')).toBe(0);
      expect(hover(s, 'fs(')).toBe(
        withLine('function fs(): vec4<f32>', 'returns a render target at @location(0)'),
      );
    }
  });
});
