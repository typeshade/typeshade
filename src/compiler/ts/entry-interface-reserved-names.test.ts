// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 3.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const HEADER = '"use typeshade";\n';
const VERTEX = `interface VO { pos: builtin<"position">; v: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): VO { return { pos: vec4(i, 0., 0., 1.), v: i }; }
`;
const BUILTIN =
  /^gl_(Position|FragCoord|FragDepth|VertexID|InstanceID|PointSize|FrontFacing|PointCoord)$/u;

const reservedIdentifiers = (text: string): string[] =>
  [...text.matchAll(/\b[A-Za-z_]\w*\b/gu)]
    .map((m) => m[0])
    .filter((name) => !BUILTIN.test(name))
    .filter((name) => /^(gl_|webgl_|_webgl_)/u.test(name) || name.includes('__'));

const bothStages = (result: ReturnType<typeof bothTake>['result']): void => {
  expect(reservedIdentifiers(result.glsl!.vertex)).toEqual([]);
  expect(reservedIdentifiers(result.glsl!.fragment)).toEqual([]);
};

describe('a GLSL name that WebGL reserves, authored (#2094)', () => {
  it('a module variable named webgl_x is spelled ts_webgl_x_ on GLSL, and WGSL keeps it', () => {
    const { result } = bothTake(`${HEADER}let webgl_x: f32 = 2.;
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v + webgl_x, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('var<private> webgl_x: f32 = 2.0;');
    expect(result.glsl!.fragment).toContain('float ts_webgl_x_ = 2.0;');
    expect(result.glsl!.fragment).toContain('_ret = vec4((v + ts_webgl_x_), 0.0, 0.0, 1.0);');
    bothStages(result);
    expect(result.eval('fs', [5])).toEqual([7, 0, 0, 1]);
  });

  it('a local named webgl_q and a field named _webgl_a', () => {
    const { result } = bothTake(`${HEADER}interface S { _webgl_a: f32; }
const K: S = { _webgl_a: 1. };
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { let webgl_q = v * 2.; return vec4(webgl_q + K._webgl_a, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('webgl_q');
    expect(result.glsl!.fragment).toContain('ts_webgl_q_');
    expect(result.glsl!.fragment).toContain('ts_webgl_a_');
    bothStages(result);
    expect(result.eval('fs', [5])).toEqual([11, 0, 0, 1]);
  });

  it('a varying named webgl_v takes one spelling in both stages', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; webgl_v: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): VO { return { pos: vec4(i, 0., 0., 1.), webgl_v: i }; }
@fragment export function fs(webgl_v: location<0, f32>): vec4 { return vec4(webgl_v, 0., 0., 1.); }
`);
    expect(result.glsl!.vertex).toContain('out float ts_webgl_v_;');
    expect(result.glsl!.fragment).toContain('in float ts_webgl_v_;');
    expect(result.wgsl).toContain('webgl_v: f32');
    bothStages(result);
    expect(result.eval('fs', [5])).toEqual([5, 0, 0, 1]);
  });

  it('a uniform named webgl_u, and a uniform named webgl whose block is a fresh name', () => {
    const { result } = bothTake(`${HEADER}declare const webgl_u: uniform<vec4>;
declare const webgl: uniform<f32>;
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return webgl_u * v * webgl; }
`);
    expect(result.wgsl).toContain('var<uniform> webgl_u: vec4<f32>;');
    expect(result.glsl!.fragment).toContain('uniform ts_webgl_u_block_ {');
    expect(result.glsl!.fragment).toContain('uniform ts_webgl_block_ {');
    bothStages(result);
  });

  it('a struct named webgl keeps a block twin that GLSL can spell', () => {
    const { result } = bothTake(`${HEADER}interface webgl { x: f32 }
declare const u: uniform<webgl>;
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v * u.x); }
`);
    bothStages(result);
  });
});

describe('a GLSL name that a writer makes by itself (#2094)', () => {
  it('a vertex parameter _x is spelled a0_x, not a__x', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; w: location<0, f32>; }
@vertex export function vs(_x: location<0, f32>): VO { return { pos: vec4(_x, 0., 0., 1.), w: _x }; }
@fragment export function fs(w: location<0, f32>): vec4 { return vec4(w, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('fn vs(@location(0) _x: f32) -> VO {');
    expect(result.glsl!.vertex).toContain('layout(location = 0) in float a0_x;');
    expect(result.glsl!.vertex).toContain('float _x = a0_x;');
    bothStages(result);
    expect(result.eval('vs', [3])).toEqual({ pos: [3, 0, 0, 1], w: 3 });
  });

  it('a vertex parameter _x beside a parameter x keeps two input spellings', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; w: location<0, f32>; }
@vertex export function vs(_x: location<0, f32>, x: location<1, f32>): VO { return { pos: vec4(_x, x, 0., 1.), w: _x }; }
@fragment export function fs(w: location<0, f32>): vec4 { return vec4(w, 0., 0., 1.); }
`);
    expect(result.glsl!.vertex).toContain('in float a0_x;');
    expect(result.glsl!.vertex).toContain('in float a_x;');
    bothStages(result);
  });

  it.each([
    ['gl', 'ts_gl_out'],
    ['webgl', 'ts_webgl_out'],
    ['_webgl', 'ts_webgl_out'],
  ])('a fragment output named like the input %s is spelled %s', (field, spelled) => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; ${field}: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): VO { return { pos: vec4(i, 0., 0., 1.), ${field}: i }; }
interface FO { ${field}: location<0, vec4>; }
@fragment export function fs(${field}: location<0, f32>): FO { return { ${field}: vec4(${field}, 0., 0., 1.) }; }
`);
    expect(result.glsl!.fragment).toContain(`layout(location = 0) out vec4 ${spelled};`);
    expect(result.glsl!.fragment).toContain(`${spelled} = vec4(${field}, 0.0, 0.0, 1.0);`);
    expect(result.wgsl).toContain(`fn fs(@location(0) ${field}: f32) -> FO {`);
    bothStages(result);
    expect(result.eval('fs', [5])).toEqual({ [field]: [5, 0, 0, 1] });
  });

  it('a fragment output gl beside a module variable gl terminates and takes a fresh spelling', () => {
    const { result } = bothTake(`${HEADER}let gl: f32 = 2.;
interface VO { pos: builtin<"position">; gl: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): VO { return { pos: vec4(i, 0., 0., 1.), gl: i }; }
interface FO { gl: location<0, vec4>; }
@fragment export function fs(gl: location<0, f32>): FO { return { gl: vec4(gl, 0., 0., 1.) }; }
`);
    expect(result.glsl!.fragment).toContain('layout(location = 0) out vec4 ts_gl_out;');
    expect(result.glsl!.fragment).toContain('in float ts_gl_;');
    bothStages(result);
    expect(result.eval('fs', [5])).toEqual({ gl: [5, 0, 0, 1] });
  });

  it('an entry named gl keeps an implementation function that GLSL can spell', () => {
    const { result } = bothTake(`${HEADER}${VERTEX}function side(): f32 { return 1.; }
@fragment export function gl(v: location<0, f32>): vec4 { if (v > 1.) { return vec4(side()); } return vec4(v, 0., 0., 1.); }
`);
    expect(result.glsl!.fragment).toContain('vec4 ts_gl_impl(float v) {');
    expect(result.glsl!.fragment).toContain('_ret = ts_gl_impl(v);');
    bothStages(result);
    expect(result.eval('gl', [5])).toEqual([1, 1, 1, 1]);
  });

  it('a program with no such name keeps the names it had', () => {
    const { result } = bothTake(`${HEADER}let k: f32 = 2.;
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v + k, 0., 0., 1.); }
`);
    expect(result.glsl!.vertex).toContain('in float a_i;');
    expect(result.glsl!.fragment).toContain('_ret = vec4((v + k), 0.0, 0.0, 1.0);');
  });
});
