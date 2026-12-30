// Verifies: Rule 7.9
import { describe, it } from 'bun:test';
import {
  agreesWithJavaScript,
  textureEntry,
  textureKernel,
} from '../../../testing/texture-programs.js';

const LOGS = `
interface P { a: RW; b: RW; }
function ol(v: f32): f32 { console.log(v); return v; }
function lt(q: RW, v: f32): RW { console.log(v); return q; }
function lp(q: RW, v: f32): P { console.log(v); return { a: q, b: q }; }
function s1(v: f32, q: RW): f32 { console.log(v + 10.); return v; }
function s2(v: f32, q: RW): f32 { console.log(v + 20.); return v * rd(q, 0); }
function t1(v: f32, q: RW, w: f32): f32 { return v + rd(q, 0) + w; }
function t2(v: f32, q: RW, w: f32): f32 { return v - rd(q, 0) - w; }`;

describe('the logs of the arguments of a chosen function keep the order of the source', () => {
  it.each([
    ['a value, then a texture', 'const f = n > 2 ? s1 : s2; out[0] = f(ol(1.), lt(a, 5.));'],
    ['a value, then a holder', 'const f = n > 2 ? s1 : s2; out[0] = f(ol(1.), lp(a, 5.).a);'],
    [
      'two values around a texture',
      'const f = n > 2 ? t1 : t2; out[0] = f(ol(1.), lt(a, 5.), ol(9.));',
    ],
    ['a choice called at once', 'out[0] = (n > 2 ? s1 : s2)(ol(1.), lt(a, 5.));'],
    ['a statement', 'const f = n > 2 ? s1 : s2; const z = f(ol(1.), lt(a, 5.)); out[0] = z;'],
    ['a value alone', 'const f = n > 2 ? s1 : s2; out[0] = f(ol(1.), a) + ol(2.);'],
  ])('%s, in a kernel', (_form, body) => {
    agreesWithJavaScript(textureKernel(body, LOGS));
  });

  it('a value, then a holder, in an entry', () => {
    agreesWithJavaScript(
      textureEntry('const f = out[1] > 0. ? s1 : s2; out[0] = f(ol(1.), lp(tex, 5.).a);', LOGS),
    );
  });
});
