// Verifies: Rule 7.9
import { describe, it } from 'bun:test';
import { agreesWithJavaScript, textureKernel } from '../../testing/texture-programs.js';

const BEFORE = `function two(t: RW, x: f32): f32 { return rd(t, 0) * 100. + x; }
function idt(t: RW): RW { return t; }
class C { constructor(public t: RW, public k: f32) {} }
function sum(s: S, x: f32): f32 { return rd(s.t, 0) * 100. + x * s.k; }`;
const CHANGES = 'xs.reduce((s, x) => { q = b; return s + x; }, 0.)';
const NEXT = 'const next = (): f32 => { q = b; return 2.; };';

const agrees = (body: string): void => {
  agreesWithJavaScript(textureKernel(body, BEFORE));
};

describe('a const of a local that names a texture keeps the texture where the local changes', () => {
  it.each([
    [
      'in a forEach',
      'let q = a; xs.forEach((x, i) => { const z = q; q = b; if (i < 2) { out[i] = rd(z, 0) * x; } });',
    ],
    [
      'in a reduce',
      'let q = a; out[0] = xs.reduce((s, x) => { const z = q; q = b; return s + rd(z, 0) * x; }, 0.);',
    ],
    [
      'in a local function that is called twice',
      'let q = a; const g = (v: f32): f32 => { const z = q; q = b; return rd(z, 0) * v; }; out[0] = g(1.); out[1] = g(2.);',
    ],
    [
      'before a store through it',
      'let q = a; xs.forEach((x) => { const z = q; q = b; wr(z, 0, x); });',
    ],
    [
      'where two locals change places',
      'let q = a; let r = b; xs.forEach((x, i) => { const z = q; q = r; r = z; if (i < 2) { out[i] = rd(q, 0) * x; } }); wr(q, 1, 77.);',
    ],
    [
      'where a second function changes it',
      `let q = a; ${NEXT} const f = (): f32 => { const z = q; next(); return rd(z, 0); }; out[0] = f(); out[1] = f();`,
    ],
    [
      'where the function gives it back',
      'let q = a; const g = (): RW => { const z = q; q = b; return z; }; out[0] = rd(g(), 0); out[1] = rd(g(), 0);',
    ],
    [
      'where it is a field',
      'let s: S = { t: a, k: 1. }; const g = (): f32 => { const z = s.t; s.t = b; return rd(z, 0); }; out[0] = g(); out[1] = g();',
    ],
  ])('%s', (_name, body) => {
    agrees(body);
  });
});

describe('a local that names a texture is read where it is passed', () => {
  it.each([
    ['before a method that changes it', `let q = a; out[0] = two(q, ${CHANGES});`],
    ['before a function that changes it', `let q = a; ${NEXT} out[0] = two(q, next()) + rd(q, 0);`],
    ['to a load', `let q = a; out[0] = rd(q, u32(${CHANGES}) * 0);`],
    ['to a store', `let q = a; textureStore(q, vec2u(0, 0), vec4(${CHANGES}));`],
    ['in a loop', `let q = a; for (let i: u32 = 0; i < 2; i++) { out[i] = two(q, ${CHANGES}); }`],
    ['through a function that gives it back', `let q = a; out[0] = two(idt(q), ${CHANGES});`],
    ['in an object', `let q = a; out[0] = sum({ t: q, k: ${CHANGES} }, 1.);`],
    ['to new', `let q = a; ${NEXT} const c = new C(q, next()); out[0] = rd(c.t, 0) * c.k;`],
    [
      'as a field',
      'let o: S = { t: a, k: 1. }; out[0] = two(o.t, xs.reduce((s, x) => { o.t = b; return s + x; }, 0.));',
    ],
    [
      'as an element',
      'const l = [a, b]; let i: u32 = 0; out[0] = two(l[i], xs.reduce((s, x) => { i = 1; return s + x; }, 0.)) + rd(l[i], 0);',
    ],
  ])('%s', (_name, body) => {
    agrees(body);
  });
});
