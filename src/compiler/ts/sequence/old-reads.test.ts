// Verifies: Rule 7.9, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothTake } from '../../../testing/both-halves.js';
import { givesOnEachEngine } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
interface P { p: vec3; }
let gv: vec3 = vec3(1., 2., 3.);
let gm: mat2x2<f32> = mat2x2<f32>(1., 2., 3., 4.);
let ga: array<P, 2> = [{ p: vec3(1., 2., 3.) }, { p: vec3(4., 5., 6.) }];
let xs: array<f32, 2> = [1., 2.];
function wy(i: i32): i32 { gv.y = 40.; return i; }
function wz(i: i32): i32 { gv.z = 40.; return i; }
function wm(i: i32): i32 { gm[0].y = 40.; return i; }
function wa(i: i32): i32 { ga[1].p.y = 40.; return i; }
function wx(i: i32): i32 { xs[1] = 40.; return i; }
function wf(): f32 { gv.y = 70.; return 7.; }
class C { v: vec3 = vec3(1., 2., 3.); w(i: i32): i32 { this.v.y = 40.; return i; } t(): f32 { this.v[this.w(1)] += 7.; return this.v.y; } }
`;

describe('a compound assignment of a component that its own index writes', () => {
  it.each([
    ['+=', 'gv[wy(1)] += 7.; return gv.y;', 9],
    ['*=', 'gv[wy(1)] *= 3.; return gv.y;', 6],
    ['++', 'gv[wy(1)]++; return gv.y;', 3],
    ['--', '--gv[wy(1)]; return gv.y;', 1],
    ['a value that writes it too', 'gv[wy(1)] += wf(); return gv.y;', 9],
    ['a value that reads the new vector', 'gv[wy(1)] -= gv.y; return gv.y;', -38],
    ['another component keeps what the index wrote', 'gv[wz(1)] += 7.; return gv.y + gv.z;', 49],
    ['a component of a column', 'gm[wm(0)][wm(1)] += 7.; return gm[0].y;', 9],
    ['a column', 'gm[wm(0)] += vec2(1., 1.); return gm[0].y;', 3],
    ['a swizzle of a column', 'gm[wm(0)].yx += vec2(1., 1.); return gm[0].y;', 3],
    ['a vector in an object', 'ga[1].p[wa(1)] += 7.; return ga[1].p.y;', 12],
    ['a vector in a field', 'return new C().t();', 9],
    [
      'a local vector',
      'let v = vec3(1., 2., 3.); const h = (): i32 => { v.y = 40.; return 1; }; v[h()] += 7.; return v.y;',
      9,
    ],
    ['the update of a loop', 'for (let i = 0; i < 1; gv[wy(1)] += 7.) { i++; } return gv.y;', 9],
  ] as const)('%s', (_, body, want) => {
    const halves = bothTake(`${HEAD}export function t(x: f32): f32 { ${body} }\n`, {
      allowedWarnings: [NO_LIBRARY_WARNING],
    });
    givesOnEachEngine(halves, 't', [1], want);
  });

  it.each([
    ['an element of an array', 'xs[wx(1)] += 7.; return xs[1];', 47],
    ['a vector in an element', 'ga[wa(1)].p.y += 7.; return ga[1].p.y;', 47],
  ] as const)('reads the new value of %s, which is an object', (_, body, want) => {
    const halves = bothTake(`${HEAD}export function t(x: f32): f32 { ${body} }\n`, {
      allowedWarnings: [NO_LIBRARY_WARNING],
    });
    givesOnEachEngine(halves, 't', [1], want);
  });
});
