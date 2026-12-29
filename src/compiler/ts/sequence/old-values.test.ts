// Verifies: Rule 7.9, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { givesOnEachEngine, takesAsTypeScript } from '../../../testing/typescript-value.js';

const vector = (...lanes: number[]): Record<string, number> =>
  Object.assign(
    [...lanes] as unknown as Record<string, number>,
    Object.fromEntries(lanes.map((v, i) => ['xyzw'[i]!, v])),
  );
const SHIMS = {
  vec3: vector,
  vec3i: vector,
  mat2x2: (a: number, b: number, c: number, d: number): unknown => [vector(a, b), vector(c, d)],
};

const HEAD = `"use typeshade";
interface S { v: vec3; }
interface W { a: array<f32, 2>; }
let gv: vec3 = vec3(1., 2., 3.);
let gi: vec3i = vec3i(1, 2, 3);
let gm: mat2x2 = mat2x2(1., 2., 3., 4.);
let gs: S = { v: vec3(1., 2., 3.) };
let gw: array<W, 2> = [{ a: [1., 2.] }, { a: [3., 4.] }];
class C { v: vec3 = vec3(1., 2., 3.); rep(i: i32): i32 { this.v = vec3(7., 8., 9.); return i; } }
function rep(i: i32): i32 { gv = vec3(7., 8., 9.); return i; }
function deep(i: i32): i32 { return rep(i); }
function may(i: i32): i32 { if (i > 1) { gv = vec3(7., 8., 9.); } return i; }
function repi(i: i32): i32 { gi = vec3i(7, 8, 9); return i; }
function repm(i: i32): i32 { gm = mat2x2(5., 6., 7., 8.); return i; }
function reps(i: i32): i32 { gs = { v: vec3(7., 8., 9.) }; return i; }
function repv(i: i32): i32 { gs.v = vec3(7., 8., 9.); return i; }
function repw(i: i32): i32 { gw = [{ a: [5., 6.] }, { a: [7., 8.] }]; return i; }
function mayw(i: i32): i32 { if (i > 1) { gw = [{ a: [5., 6.] }, { a: [7., 8.] }]; } return 1; }
function writew(i: i32): i32 { gw[1].a[0] = 50.; return i; }
`;
const program = (body: string): string =>
  `${HEAD}export function t(x: f32): f32 { gv = vec3(1., 2., 3.); ${body} }\n`;

describe('an index that replaces what it reads', () => {
  it.each([
    ['a vector', 'return gv[rep(1)] + gv[1] * 10.;', 82],
    ['a vector, through a second call', 'return gv[deep(1)];', 2],
    ['a vector, on one path that is not taken', 'return gv[may(1)] + gv[1] * 10.;', 22],
    ['a vector, on one path that is taken', 'return gv[may(2)] + gv[2] * 10.;', 93],
    ['an integer vector', 'return f32(gi[repi(1)]);', 2],
    ['a column of a matrix', 'return gm[repm(1)].x;', 3],
    ['an element of a column', 'return gm[repm(1)][0];', 3],
    ['a component of a column', 'return gm[0][repm(1)];', 2],
    ['a vector of a replaced object', 'return gs.v[reps(1)];', 2],
    ['a vector of a field', 'return gs.v[repv(1)];', 2],
    ['a vector of an instance', 'const c = new C(); return c.v[c.rep(1)];', 2],
    [
      'a local vector',
      'let v = vec3(1., 2., 3.); const h = (): i32 => { v = vec3(4., 5., 6.); return 1; }; return v[h()] + v[1] * 10.;',
      52,
    ],
    [
      'a vector in a loop',
      'let r = 0.; for (let k = 0; k < 3; k++) { gv = vec3(1., 2., 3.); r += gv[rep(k)]; } return r;',
      6,
    ],
    ['a list of an object, before a later index', 'return gw[repw(1)].a[0];', 3],
    ['a list, before an index that writes the new one', 'return gw[repw(1)].a[writew(0)];', 3],
  ] as const)('reads %s from before', (_, body, want) => {
    takesAsTypeScript(program(body), 't', [1], want, [], SHIMS);
  });

  it.each([
    ['a component', 'gv[1]', 'gv.y = 40.;', 2],
    ['a component at an index', 'gv[1]', 'gv[i] = 40.;', 2],
    ['two components', 'gv[1]', 'gv.xy = vec2(40., 50.);', 2],
    ['a component, and replaces it', 'gv[1]', 'gv.y = 40.; gv = vec3(7., 8., 9.);', 2],
    ['a component that a swizzle reads', 'gv.zyx[1]', 'gv.y = 40.;', 2],
    ['a column', 'gm[1].x', 'gm[1] = vec2(7., 8.);', 3],
    ['a component of a column', 'gm[1].x', 'gm[1].x = 7.;', 3],
    ['a component of a field', 'gs.v[1]', 'gs.v.y = 40.;', 2],
  ] as const)('reads a value from before an index that writes %s', (_, read, write, want) => {
    const source = program(`return ${read.replace('[1]', '[f(1)]')};`).replace(
      'export function t',
      `function f(i: i32): i32 { ${write} return i; }\nexport function t`,
    );
    givesOnEachEngine(bothTake(source), 't', [1], want);
  });

  it('reads an element of a list with what the index writes into it', () => {
    const source = `"use typeshade";
let gl: array<vec3, 2> = [vec3(1., 2., 3.), vec3(4., 5., 6.)];
function f(i: i32): i32 { gl[1].y = 40.; return i; }
export function t(x: f32): f32 { return gl[f(1)].y + gl[f(1)][1]; }
`;
    givesOnEachEngine(bothTake(source), 't', [1], 80);
  });

  it('reads a vector of workgroup memory before a barrier in the index', () => {
    const source = `"use typeshade";
let wv: workgroup<vec3>;
declare const buf: storage<array<f32>, "read_write">;
function f(): i32 { workgroupBarrier(); return 1; }
@compute([4]) export function c() { const w = wv[f()]; buf[0] = w; }
`;
    expect(bothTake(source).result.wgsl).toMatch(/let (\w+) = wv;\s+let (\w+) = f\(\);/);
  });

  it('refuses a list that a later index writes, where the first may have replaced it', () => {
    bothRefuse(
      program('return gw[mayw(1)].a[writew(0)];'),
      'TS8099',
      '"mayw(1)" may put another value in the place of "gw", and a later index of the same read ' +
        'writes into "gw", so what it writes into depends on the run. That is not supported yet. ' +
        'To read the new value, take "mayw(1)" in a const on a line of its own first.',
    );
  });

  it('copies nothing where the index writes something else', () => {
    const wgsl = bothTake(program('return gv[repi(1)];')).result.wgsl!;
    expect(wgsl).not.toMatch(/= gv;/);
    expect(wgsl).toMatch(/return gv\[/);
  });
});
