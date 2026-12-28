// Verifies: Rule 12.3 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { checkDocuments } from '../check.js';

const checked = (text: string): string[] =>
  checkDocuments([{ path: 'a.shade.ts', uri: '/a.shade.ts', text }]).diagnostics.map(
    (d) => `${d.severity} ${d.code} ${d.message}`,
  );

const TS8015 = (text: string): string[] =>
  compile(text)
    .diagnostics.filter((d) => d.code === 'TS8015')
    .map((d) => d.message);

const NESTED = 'declare const scale: uniform<array<array<vec4, 2>, 2>>;';
const nested = (name: string): string =>
  `@fragment export function ${name}(): vec4 { return scale[0][0]; }`;
const plain = (name: string): string =>
  `@fragment export function ${name}(q: location<0, vec2>): vec4 { return vec4(q, 0., 1.); }`;
const file = (...parts: string[]): string => ['"use typeshade";', ...parts].join('\n');

const HOST = 'export declare function project(p: vec2, h: f32): vec4;';

describe('typeshade check on a file whose GLSL the host picks (#3254)', () => {
  it('takes a colour entry and a picking entry, where compile() still says why glsl is undefined', () => {
    const text = file(plain('color'), plain('pick'));
    expect(checked(text)).toEqual([]);
    expect(TS8015(text)).toHaveLength(1);
    expect(compile(text).glsl).toBeUndefined();
  });

  it('names only the entry that has no GLSL', () => {
    const rows = checked(file(NESTED, plain('color'), nested('pick')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toStartWith(
      "warning TS8015 Backend emit failed: no GLSL ES 3.00 program for 'pick': ",
    );
    expect(rows[0]).toContain("uniform binding 'scale' must be a struct");
  });

  it('reports one mistake once, with each entry that it stops', () => {
    const rows = checked(file(NESTED, nested('color'), nested('pick')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("no GLSL ES 3.00 program for 'color', 'pick': ");
  });

  it('checks the entries of the other stage too', () => {
    const vertex = `@vertex export function vs(): builtin<"position"> { return scale[0][0]; }`;
    const rows = checked(file(NESTED, vertex, plain('color'), plain('pick')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("uniform binding 'scale' must be a struct");
  });

  it('takes a library that calls a host function, where compile() says why it has no text', () => {
    const text = file(HOST, 'export function lift(p: vec2): vec4 { return project(p, 1.); }');
    expect(checked(text)).toEqual([]);
    expect(TS8015(text)).toHaveLength(1);
    expect(compile(text).glsl!.library).toBeUndefined();
  });

  it('keeps the warning about a recursive library, whose text calls a check that GLSL lacks', () => {
    const text = file(
      'export function sum(n: i32): i32 { if (n <= 0) { return 0; } return n + sum(n - 1); }',
    );
    expect(TS8015(text)[0]).toContain('a checked cast or a recursive call');
    expect(checked(text)).toEqual(TS8015(text).map((m) => `warning TS8015 ${m}`));
  });

  const PAIR = [
    'declare const t: texture_2d<f32>;',
    'declare const a: sampler;',
    'declare const b: sampler;',
    `@vertex export function vs(): builtin<"position"> {
  return textureSampleLevel(t, a, vec2(0.), 0.);
}`,
  ];
  const sampling = (name: string, sampler: string): string =>
    `@fragment export function ${name}(): vec4 { return textureSample(t, ${sampler}, vec2(0.)); }`;

  it('reports a fragment entry that no vertex entry links with', () => {
    const rows = checked(file(...PAIR, sampling('color', 'b'), sampling('pick', 'b')));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("no GLSL ES 3.00 program for 'color', 'pick': ");
    const one = checked(file(...PAIR, sampling('color', 'a'), sampling('pick', 'b')));
    expect(one).toHaveLength(1);
    expect(one[0]).toContain("no GLSL ES 3.00 program for 'pick': ");
  });

  it('takes entries that link with one of the vertex entries', () => {
    const other = `@vertex export function other(): builtin<"position"> {
  return textureSampleLevel(t, b, vec2(0.), 0.);
}`;
    expect(checked(file(...PAIR, other, sampling('color', 'a'), sampling('pick', 'b')))).toEqual(
      [],
    );
  });

  const MESH = `interface V { pos: builtin<"position">; uv: vec2; }
@vertex export function mesh(): V { return { pos: vec4(0.), uv: vec2(0.) }; }
@fragment export function lit(v: V): vec4 { return vec4(v.uv, 0., 1.); }`;

  it('takes a depth-only vertex entry beside a vertex and a fragment entry', () => {
    const shadow = '@vertex export function shadow(): builtin<"position"> { return vec4(0.); }';
    expect(checked(file(MESH, shadow))).toEqual([]);
  });

  it('takes a fragment entry whose inputs the vertex shader of the host writes', () => {
    const post =
      '@fragment export function post(q: location<3, vec2>): vec4 { return vec4(q, 0., 1.); }';
    expect(checked(file(MESH, post))).toEqual([]);
  });

  it('reports a compute entry with no pass program beside an entry with no GLSL', () => {
    const store = 'declare const img: texture_storage_2d<"rgba8snorm", "write">;';
    const compute =
      '@compute([4]) export function cs() { textureStore(img, vec2i(0, 0), vec4(1.)); }';
    const rows = checked(file(NESTED, store, plain('color'), nested('pick'), compute));
    expect(rows).toHaveLength(2);
    expect(rows.join()).toContain("no GLSL ES 3.00 program for 'pick': ");
    expect(rows.join()).toContain("compute entry 'cs' has no WebGL2 pass program: ");
  });

  it('reports two mistakes of two entries', () => {
    const list = 'declare const other: uniform<array<array<vec4, 3>, 2>>;';
    const pick = '@fragment export function pick(): vec4 { return other[0][0]; }';
    const rows = checked(file(NESTED, list, nested('color'), pick));
    expect(
      rows.map((r) => /program for '(\w+)': .*uniform binding '(\w+)'/.exec(r)?.slice(1)),
    ).toEqual([
      ['color', 'scale'],
      ['pick', 'other'],
    ]);
  });
});
