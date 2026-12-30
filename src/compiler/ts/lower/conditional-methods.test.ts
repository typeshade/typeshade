// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { CpuTexture } from '../../../core/cpu-texture.js';
import { bothTake } from '../../../testing/both-halves.js';
import { agreesWithJavaScript, textureKernel } from '../../../testing/texture-programs.js';

const HELPERS = `let g: f32 = 0.;
function next(): f32 { g += 1.; return g; }
function logged(x: f32): f32 { console.log(x); return x; }
function one(x: f32, y: f32): f32 { return x * 2. + y; }
function two(x: f32, y: f32): f32 { return x - y + g; }
class P { constructor(readonly x: f32, readonly y: f32) {} }
function sum(p: P, x: f32): f32 { return p.x * 10. + p.y + x; }
class In { constructor(readonly a: array<f32, 2>) {} }
function made(c: bool): In | undefined { return c ? new In([5., 6.]) : undefined; }`;
const LISTS = 'const ps: array<P, 2> = [new P(1., 2.), new P(3., 4.)]; const p = new P(5., 6.);';
const ANY = 'xs.some((x) => { console.log(x); g += 1.; return x > 2.; })';
const EACH = (body: string): string => `xs.forEach((d) => { ${body} })`;
const CHOSEN = 'const v = n > 2 ? one : two;';
const SUM = 'xs.reduce((s, x) => { g += x; return s + g; }, 0.)';
const INDEX = `u32(Math.min(Math.max(${SUM}, 0.), 1.))`;
const FOUND = '((x) => { g += x; return g > 2.; })';
const STORES = 'xs.reduce((s, x) => s + wr(a, 0, x), 0.)';

describe('a method whose function has an effect, in a part that may not run', () => {
  it.each([
    [
      'a reduce that writes what the part before it writes',
      `out[0] = next() + (n > 2 ? ${SUM} : 0.);`,
      `const p = next(); let r = 0.; if (n > 2) { r = ${SUM}; } out[0] = p + r;`,
    ],
    [
      'a reduce whose condition reads what the part before it writes',
      `out[0] = next() + (g > 0. ? ${STORES} : 0.);`,
      `const p = next(); let r = 0.; if (g > 0.) { r = ${STORES}; } out[0] = p + r;`,
    ],
    [
      'a reduce that writes what the part before it reads',
      'out[0] = g + (n > 2 ? xs.reduce((s, x) => s + next(), 0.) : 0.);',
      'const p = g; let r = 0.; if (n > 2) { r = xs.reduce((s, x) => s + next(), 0.); } out[0] = p + r;',
    ],
    [
      'a reduce that reads what the part before it writes',
      'out[0] = next() + (n > 2 ? xs.reduce((s, x) => s + x * g, 0.) : 0.);',
      'const p = next(); let r = 0.; if (n > 2) { r = xs.reduce((s, x) => s + x * g, 0.); } out[0] = p + r;',
    ],
    [
      'a reduce after another reduce, where both write',
      `out[0] = ${SUM} + (n > 2 ? xs.reduce((s, x) => s + next(), 0.) : 0.);`,
      `const p = ${SUM}; let r = 0.; if (n > 2) { r = xs.reduce((s, x) => s + next(), 0.); } out[0] = p + r;`,
    ],
    [
      'a call of the host before a reduce that calls it',
      'out[0] = logged(9.) + (n > 2 ? xs.reduce((s, x) => s + logged(x), 0.) : 0.);',
      'const p = logged(9.); let r = 0.; if (n > 2) { r = xs.reduce((s, x) => s + logged(x), 0.); } out[0] = p + r;',
    ],
    [
      'a some after a part that writes',
      `out[0] = next() > 9. || (n > 2 && xs.some${FOUND}) ? 5. : g;`,
      `const p = next(); let r = p > 9.; if (!r) { if (n > 2) { r = xs.some${FOUND}; } } out[0] = r ? 5. : g;`,
    ],
    [
      'an every alone',
      `out[0] = n > 2 && xs.every${FOUND} ? 5. : 6.;`,
      `let r = false; if (n > 2) { r = xs.every${FOUND}; } out[0] = r ? 5. : 6.;`,
    ],
    [
      'a findIndex after a part that writes',
      `out[0] = next() + f32(n > 2 ? xs.findIndex${FOUND} : 0);`,
      `const p = next(); let r = 0; if (n > 2) { r = xs.findIndex${FOUND}; } out[0] = p + f32(r);`,
    ],
    [
      'a reduce after a store in the same outer arm',
      `out[0] = n > 2 ? wr(a, 0, 8.) + (n > 3 ? ${STORES} : 2.) : 0.;`,
      `let q = 0.; if (n > 2) { const p = wr(a, 0, 8.); let r = 2.; if (n > 3) { r = ${STORES}; } q = p + r; } out[0] = q;`,
    ],
    [
      'a reduce that reads what a store in the outer arm that does not run writes',
      `out[0] = n > 5 ? wr(a, 0, 8.) + (n > 2 ? xs.reduce((s, x) => s + rd(a, 0) * x, 0.) : 2.) : 0.;`,
      `let q = 0.; if (n > 5) { const p = wr(a, 0, 8.); let r = 2.; if (n > 2) { r = xs.reduce((s, x) => s + rd(a, 0) * x, 0.); } q = p + r; } out[0] = q;`,
    ],
    [
      'a reduce after a store in its own arm',
      `out[0] = n > 2 ? wr(a, 0, 8.) + ${STORES} : 0.;`,
      `let q = 0.; if (n > 2) { const p = wr(a, 0, 8.); q = p + ${STORES}; } out[0] = q;`,
    ],
    [
      'a reduce in an arm of an arm',
      `out[0] = n > 5 ? (n > 2 ? ${SUM} : 1.) : 0.;`,
      `let q = 0.; if (n > 5) { let r = 1.; if (n > 2) { r = ${SUM}; } q = r; } out[0] = q;`,
    ],
    [
      'a some after a part that writes in an arm of an "&&"',
      `out[0] = n > 5 && (next() > 0. && xs.some${FOUND}) ? 5. : g;`,
      `let r = false; if (n > 5) { const p = next(); if (p > 0.) { r = xs.some${FOUND}; } } out[0] = r ? 5. : g;`,
    ],
    [
      'a some after a call in the second part of the same "&&"',
      `out[0] = n > 2 && next() > 0. && xs.some${FOUND} ? 5. : 6.;`,
      `let r = false; if (n > 2) { const p = next() > 0.; if (p) { r = xs.some${FOUND}; } } out[0] = r ? 5. : 6.;`,
    ],
    [
      'a some after a call in an arm of the first part of an "||"',
      `out[0] = (n > 2 && next() > 0.) || xs.some${FOUND} ? 5. : 6.;`,
      `let r = false; if (n > 2) { r = next() > 0.; } if (!r) { r = xs.some${FOUND}; } out[0] = r ? 5. : 6.;`,
    ],
    [
      'a reduce after a choice whose arm writes',
      `out[0] = (n > 2 ? next() : 0.) + (n > 1 ? ${SUM} : 0.);`,
      `let p = 0.; if (n > 2) { p = next(); } let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = p + r;`,
    ],
    [
      'a reduce in a choice whose condition has an arm that writes',
      `out[0] = (n > 2 ? next() : 0.) > 0. ? ${SUM} : 0.;`,
      `let p = 0.; if (n > 2) { p = next(); } let r = 0.; if (p > 0.) { r = ${SUM}; } out[0] = r;`,
    ],
    [
      'a reduce in an argument of a chosen function after an argument that writes',
      `${CHOSEN} out[0] = v(next(), n > 1 ? ${SUM} : 0.);`,
      `${CHOSEN} const p = next(); let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(p, r);`,
    ],
    [
      'a reduce that writes what an earlier argument of a chosen function reads',
      `${CHOSEN} out[0] = v(g, n > 1 ? ${SUM} : 0.);`,
      `${CHOSEN} const p = g; let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(p, r);`,
    ],
    [
      'a reduce in an argument of a chosen function after an argument whose arm writes',
      `${CHOSEN} out[0] = v(n > 1 ? next() : 2., n > 1 ? ${SUM} : 0.);`,
      `${CHOSEN} let p = 2.; if (n > 1) { p = next(); } let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(p, r);`,
    ],
    [
      'a reduce in an argument of a chosen function whose call has a call before it',
      `${CHOSEN} out[0] = next() * v(2., n > 1 ? ${SUM} : 0.);`,
      `${CHOSEN} const p = next(); let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = p * v(2., r);`,
    ],
    [
      'a reduce in an argument of a chosen function whose result another one takes',
      `${CHOSEN} out[0] = next() * v(v(n > 1 ? ${SUM} : 0., 1.), 2.);`,
      `${CHOSEN} const p = next(); let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = p * v(v(r, 1.), 2.);`,
    ],
    [
      'a reduce in a chosen call that is an argument of a chosen call after one that writes',
      `${CHOSEN} out[0] = v(next(), v(2., n > 1 ? ${SUM} : 0.));`,
      `${CHOSEN} const p = next(); let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(p, v(2., r));`,
    ],
    [
      'a reduce in an arm whose other arm calls a chosen function',
      `${CHOSEN} out[0] = n > 1 ? (n > 2 ? ${SUM} : 0.) : v(next(), 1.);`,
      `${CHOSEN} let q = 0.; if (n > 1) { let r = 0.; if (n > 2) { r = ${SUM}; } q = r; } else { q = v(next(), 1.); } out[0] = q;`,
    ],
    [
      'a reduce that logs in an argument of a chosen function after one that logs',
      `${CHOSEN} out[0] = v(logged(1.), n > 1 ? xs.reduce((s, x) => s + logged(x), 0.) : 0.);`,
      `${CHOSEN} const p = logged(1.); let r = 0.; if (n > 1) { r = xs.reduce((s, x) => s + logged(x), 0.); } out[0] = v(p, r);`,
    ],
    [
      'a reduce in an argument of a chosen function after one that writes nothing',
      `${CHOSEN} out[0] = v(2., n > 1 ? ${SUM} : 0.);`,
      `${CHOSEN} let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(2., r);`,
    ],
    [
      'a method in the index of a list in an arm, beside an argument that writes the same',
      `${LISTS} out[0] = sum(n > 1 ? ps[${ANY} ? 1 : 0] : p, n > 2 ? ${SUM} : 1.);`,
      `${LISTS} let q = p; if (n > 1) { q = ps[${ANY} ? 1 : 0]; } let r = 1.; if (n > 2) { r = ${SUM}; } out[0] = sum(q, r);`,
    ],
    [
      'a forEach in each arm of a function that gives nothing',
      `const f = (c: bool): void => c ? ${EACH('g += d;')} : ${EACH('g += 1.;')}; if (n > 1) { f(n > 2); }`,
      `if (n > 1) { if (n > 2) { ${EACH('g += d;')} } else { ${EACH('g += 1.;')} } }`,
    ],
    [
      'a forEach in an arm whose other arm is undefined',
      `const f = (e: f32): void => e > 1. ? ${EACH('g += d;')} : undefined; f(xs[0]); f(xs[1]);`,
      `if (xs[0] > 1.) { ${EACH('g += d;')} } if (xs[1] > 1.) { ${EACH('g += d;')} }`,
    ],
    [
      'a forEach in the arms of the function of another forEach',
      `xs.forEach((e) => e > 1. ? ${EACH('g += d;')} : ${EACH('console.log(d);')});`,
      `for (let i = 0; i < n; i++) { if (xs[i] > 1.) { ${EACH('g += d;')} } else { ${EACH('console.log(d);')} } }`,
    ],
    [
      'a reduce in the index of a member of an object that may be absent',
      `const w = made(n > 2); out[0] = (w?.a[${INDEX}] ?? 1.) + g;`,
      `const w = made(n > 2); let r = 1.; if (w !== undefined) { r = w.a[${INDEX}]; } out[0] = r + g;`,
    ],
    [
      'a reduce on each side of the ?? of an object that may be absent',
      `const w = made(n > 2); out[0] = (w?.a[${INDEX}] ?? ${SUM}) + g;`,
      `const w = made(n > 2); let r = 0.; if (w !== undefined) { r = w.a[${INDEX}]; } else { r = ${SUM}; } out[0] = r + g;`,
    ],
  ])('gives the value of TypeScript, as its statements do, for %s', (_form, inPart, statements) => {
    for (const written of [inPart, statements])
      for (const count of [1, 2, 3, 6])
        agreesWithJavaScript(textureKernel(`${written} out[1] = g;`, HELPERS), { count });
  });

  it('takes a method that gives a vector', () => {
    const sum = 'xs.reduce((s, x) => { g += x; return s + vec2f(x); }, vec2f(1., 2.))';
    const { module } = bothTake(
      textureKernel(`out[0] = (n > 2 ? ${sum} : vec2f(1.)).x; out[1] = g;`, HELPERS),
      { allowedWarnings: ['TS8070'] },
    ).result;
    const runs = [3, 2].map((count) => {
      const out = [0, 0];
      const texture = new CpuTexture(2, 1, 'r32float');
      const args = [out, texture, texture, [0.5, 3, -1], count] as never[];
      compileModuleJs(module).fns['main']!(...args);
      return out;
    });
    expect(runs).toEqual([
      [3.5, 2.5],
      [1, 0],
    ]);
  });
});
