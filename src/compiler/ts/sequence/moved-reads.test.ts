// Verifies: Rule 7.9
import { describe, it } from 'bun:test';
import {
  agreesWithJavaScript,
  textureEntry,
  textureKernel,
} from '../../../testing/texture-programs.js';

const GIVES = `
interface P { a: RW; b: RW; }
function wt(q: RW, r: RW, v: f32): RW { wr(r, 0, v); return q; }
function wp(q: RW, r: RW, v: f32): P { wr(r, 0, v); return { a: q, b: r }; }
function k1(v: f32, q: RW): f32 { return v + rd(q, 0) * 10.; }
function k2(v: f32, q: RW): f32 { return v * 2. + rd(q, 1); }
function b1(q: RW, r: RW): f32 { return rd(q, 0) * 3. + rd(r, 1); }
function b2(q: RW, r: RW): f32 { return rd(q, 1) * 5. + rd(r, 0); }`;
const CHOSEN = 'const f = n > 2 ? k1 : k2; ';

describe('a call that gives a texture runs in the order of the arguments of a chosen function', () => {
  it.each([
    ['after an argument that stores', `${CHOSEN}out[0] = f(wr(a, 0, 8.), wt(a, a, 5.));`],
    ['after an argument that reads', `${CHOSEN}out[0] = f(rd(a, 0), wt(a, a, 5.));`],
    ['as a field of its result', `${CHOSEN}out[0] = f(wr(a, 0, 8.), wp(a, a, 5.).b);`],
    ['for a call without a choice', 'out[0] = k1(wr(a, 0, 8.), wt(a, a, 5.));'],
    ['through a variable', `${CHOSEN}let q = a; q = b; out[0] = f(wr(q, 0, 8.), wt(q, q, 5.));`],
    [
      'where the choice is called at once',
      'out[0] = (n > 2 ? b1 : b2)(wt(a, a, 5.), wt(b, a, 9.));',
    ],
    [
      'in a call in an argument',
      `${CHOSEN}out[0] = f(wr(a, 0, 8.), wt(a, a, f(1., wt(a, a, 2.))));`,
    ],
  ])('%s, in a kernel', (_form, body) => {
    agreesWithJavaScript(textureKernel(body, GIVES), { isSame: true });
  });

  const STATE = `
interface P { a: RW; b: RW; }
let g: f32 = 0.;
function so(v: f32): f32 { out[1] = out[1] * 3. + v; return out[1]; }
function mp(v: f32): P { out[1] = out[1] * 5. + v; return { a: tex, b: tex2 }; }
function m1(v: f32, q: RW): f32 { return v + rd(q, 0) + out[1]; }
function m2(v: f32, q: RW): f32 { return v * 2. + rd(q, 1) + out[1]; }`;

  it.each([
    ['a field', 'const f = out[1] > 0. ? m1 : m2; out[0] = f(so(1.), mp(3.).b);'],
    ['a choice called at once', 'out[0] = (out[1] > 0. ? m1 : m2)(so(1.), mp(3.).b);'],
  ])('%s, in an entry', (_form, body) => {
    agreesWithJavaScript(textureEntry(body, STATE));
  });
});
