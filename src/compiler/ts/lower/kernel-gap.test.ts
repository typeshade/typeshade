// Verifies: Rule 7.9
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { mayNotRun, readsAfterWrite, SEEN_BY_THE_HOST } from '../../../testing/may-not-run.js';
import { agreesWithJavaScript, textureKernel } from '../../../testing/texture-programs.js';

const ARRAY = 'an array of "main"';
const HELPERS = `let g: f32 = 0.;
function next(): f32 { g += 1.; return g; }
function logged(x: f32): f32 { console.log(x); return x; }
function one(x: f32, y: f32): f32 { return x * 2. + y; }
function two(x: f32, y: f32): f32 { return x - y + g; }`;
const CHOSEN = 'const v = n > 2 ? one : two;';
const SUM = 'xs.reduce((s, x) => { g += x; return s + g; }, 0.)';
const FOUND = '((x) => { g += x; return g > 2.; })';
const STORES = 'xs.reduce((s, x) => s + wr(a, 0, x), 0.)';

describe('the form that the refusal of a method in a part that may not run advises', () => {
  it.each([
    [
      'a reduce that writes what the part before it writes',
      `out[0] = next() + (n > 2 ? ${SUM} : 0.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `const p = next(); let r = 0.; if (n > 2) { r = ${SUM}; } out[0] = p + r;`,
    ],
    [
      'a reduce whose condition reads what the part before it writes',
      `out[0] = next() + (g > 0. ? ${STORES} : 0.);`,
      mayNotRun(ARRAY, 'writes "a"'),
      `const p = next(); let r = 0.; if (g > 0.) { r = ${STORES}; } out[0] = p + r;`,
    ],
    [
      'a reduce that writes what the part before it reads',
      'out[0] = g + (n > 2 ? xs.reduce((s, x) => s + next(), 0.) : 0.);',
      mayNotRun(ARRAY, 'writes "g"'),
      'const p = g; let r = 0.; if (n > 2) { r = xs.reduce((s, x) => s + next(), 0.); } out[0] = p + r;',
    ],
    [
      'a reduce that reads what the part before it writes',
      'out[0] = next() + (n > 2 ? xs.reduce((s, x) => s + x * g, 0.) : 0.);',
      readsAfterWrite(ARRAY),
      'const p = next(); let r = 0.; if (n > 2) { r = xs.reduce((s, x) => s + x * g, 0.); } out[0] = p + r;',
    ],
    [
      'a reduce after another reduce, where both write',
      `out[0] = ${SUM} + (n > 2 ? xs.reduce((s, x) => s + next(), 0.) : 0.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `const p = ${SUM}; let r = 0.; if (n > 2) { r = xs.reduce((s, x) => s + next(), 0.); } out[0] = p + r;`,
    ],
    [
      'a call of the host before a reduce that calls it',
      'out[0] = logged(9.) + (n > 2 ? xs.reduce((s, x) => s + logged(x), 0.) : 0.);',
      mayNotRun(ARRAY, SEEN_BY_THE_HOST),
      'const p = logged(9.); let r = 0.; if (n > 2) { r = xs.reduce((s, x) => s + logged(x), 0.); } out[0] = p + r;',
    ],
    [
      'a some after a part that writes',
      `out[0] = next() > 9. || (n > 2 && xs.some${FOUND}) ? 5. : g;`,
      mayNotRun(ARRAY, 'writes "g"', { method: 'some', start: 'false' }),
      `const p = next(); let r = p > 9.; if (!r) { if (n > 2) { r = xs.some${FOUND}; } } out[0] = r ? 5. : g;`,
    ],
    [
      'an every alone',
      `out[0] = n > 2 && xs.every${FOUND} ? 5. : 6.;`,
      mayNotRun(ARRAY, 'writes "g"', { method: 'every', start: 'false' }),
      `let r = false; if (n > 2) { r = xs.every${FOUND}; } out[0] = r ? 5. : 6.;`,
    ],
    [
      'a findIndex after a part that writes',
      `out[0] = next() + f32(n > 2 ? xs.findIndex${FOUND} : 0);`,
      mayNotRun(ARRAY, 'writes "g"', { method: 'findIndex', start: '0' }),
      `const p = next(); let r = 0; if (n > 2) { r = xs.findIndex${FOUND}; } out[0] = p + f32(r);`,
    ],
    [
      'a reduce after a store in the same outer arm',
      `out[0] = n > 2 ? wr(a, 0, 8.) + (n > 3 ? ${STORES} : 2.) : 0.;`,
      mayNotRun(ARRAY, 'writes "a"'),
      `let q = 0.; if (n > 2) { const p = wr(a, 0, 8.); let r = 2.; if (n > 3) { r = ${STORES}; } q = p + r; } out[0] = q;`,
    ],
    [
      'a reduce that reads what a store in the outer arm that does not run writes',
      `out[0] = n > 5 ? wr(a, 0, 8.) + (n > 2 ? xs.reduce((s, x) => s + rd(a, 0) * x, 0.) : 2.) : 0.;`,
      readsAfterWrite(ARRAY),
      `let q = 0.; if (n > 5) { const p = wr(a, 0, 8.); let r = 2.; if (n > 2) { r = xs.reduce((s, x) => s + rd(a, 0) * x, 0.); } q = p + r; } out[0] = q;`,
    ],
    [
      'a reduce after a store in its own arm',
      `out[0] = n > 2 ? wr(a, 0, 8.) + ${STORES} : 0.;`,
      mayNotRun(ARRAY, 'writes "a"'),
      `let q = 0.; if (n > 2) { const p = wr(a, 0, 8.); q = p + ${STORES}; } out[0] = q;`,
    ],
    [
      'a reduce in an arm of an arm',
      `out[0] = n > 5 ? (n > 2 ? ${SUM} : 1.) : 0.;`,
      mayNotRun(ARRAY, 'writes "g"'),
      `let q = 0.; if (n > 5) { let r = 1.; if (n > 2) { r = ${SUM}; } q = r; } out[0] = q;`,
    ],
    [
      'a some after a part that writes in an arm of an "&&"',
      `out[0] = n > 5 && (next() > 0. && xs.some${FOUND}) ? 5. : g;`,
      mayNotRun(ARRAY, 'writes "g"', { method: 'some', start: 'false' }),
      `let r = false; if (n > 5) { const p = next(); if (p > 0.) { r = xs.some${FOUND}; } } out[0] = r ? 5. : g;`,
    ],
    [
      'a some after a call in the second part of the same "&&"',
      `out[0] = n > 2 && next() > 0. && xs.some${FOUND} ? 5. : 6.;`,
      mayNotRun(ARRAY, 'writes "g"', { method: 'some', start: 'false' }),
      `let r = false; if (n > 2) { const p = next() > 0.; if (p) { r = xs.some${FOUND}; } } out[0] = r ? 5. : 6.;`,
    ],
    [
      'a some after a call in an arm of the first part of an "||"',
      `out[0] = (n > 2 && next() > 0.) || xs.some${FOUND} ? 5. : 6.;`,
      mayNotRun(ARRAY, 'writes "g"', { method: 'some', start: 'false' }),
      `let r = false; if (n > 2) { r = next() > 0.; } if (!r) { r = xs.some${FOUND}; } out[0] = r ? 5. : 6.;`,
    ],
    [
      'a reduce after a choice whose arm writes',
      `out[0] = (n > 2 ? next() : 0.) + (n > 1 ? ${SUM} : 0.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `let p = 0.; if (n > 2) { p = next(); } let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = p + r;`,
    ],
    [
      'a reduce in a choice whose condition has an arm that writes',
      `out[0] = (n > 2 ? next() : 0.) > 0. ? ${SUM} : 0.;`,
      mayNotRun(ARRAY, 'writes "g"'),
      `let p = 0.; if (n > 2) { p = next(); } let r = 0.; if (p > 0.) { r = ${SUM}; } out[0] = r;`,
    ],
    [
      'a reduce in an argument of a chosen function after an argument that writes',
      `${CHOSEN} out[0] = v(next(), n > 1 ? ${SUM} : 0.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `${CHOSEN} const p = next(); let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(p, r);`,
    ],
    [
      'a reduce that writes what an earlier argument of a chosen function reads',
      `${CHOSEN} out[0] = v(g, n > 1 ? ${SUM} : 0.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `${CHOSEN} const p = g; let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(p, r);`,
    ],
    [
      'a reduce in an argument of a chosen function after an argument whose arm writes',
      `${CHOSEN} out[0] = v(n > 1 ? next() : 2., n > 1 ? ${SUM} : 0.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `${CHOSEN} let p = 2.; if (n > 1) { p = next(); } let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(p, r);`,
    ],
    [
      'a reduce in an argument of a chosen function whose call has a call before it',
      `${CHOSEN} out[0] = next() * v(2., n > 1 ? ${SUM} : 0.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `${CHOSEN} const p = next(); let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = p * v(2., r);`,
    ],
    [
      'a reduce in an argument of a chosen function whose result another one takes',
      `${CHOSEN} out[0] = next() * v(v(n > 1 ? ${SUM} : 0., 1.), 2.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `${CHOSEN} const p = next(); let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = p * v(v(r, 1.), 2.);`,
    ],
    [
      'a reduce in a chosen call that is an argument of a chosen call after one that writes',
      `${CHOSEN} out[0] = v(next(), v(2., n > 1 ? ${SUM} : 0.));`,
      mayNotRun(ARRAY, 'writes "g"'),
      `${CHOSEN} const p = next(); let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(p, v(2., r));`,
    ],
    [
      'a reduce in an arm whose other arm calls a chosen function',
      `${CHOSEN} out[0] = n > 1 ? (n > 2 ? ${SUM} : 0.) : v(next(), 1.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `${CHOSEN} let q = 0.; if (n > 1) { let r = 0.; if (n > 2) { r = ${SUM}; } q = r; } else { q = v(next(), 1.); } out[0] = q;`,
    ],
    [
      'a reduce that logs in an argument of a chosen function after one that logs',
      `${CHOSEN} out[0] = v(logged(1.), n > 1 ? xs.reduce((s, x) => s + logged(x), 0.) : 0.);`,
      mayNotRun(ARRAY, SEEN_BY_THE_HOST),
      `${CHOSEN} const p = logged(1.); let r = 0.; if (n > 1) { r = xs.reduce((s, x) => s + logged(x), 0.); } out[0] = v(p, r);`,
    ],
    [
      'a reduce in an argument of a chosen function after one that writes nothing',
      `${CHOSEN} out[0] = v(2., n > 1 ? ${SUM} : 0.);`,
      mayNotRun(ARRAY, 'writes "g"'),
      `${CHOSEN} let r = 0.; if (n > 1) { r = ${SUM}; } out[0] = v(2., r);`,
    ],
  ])('compiles and gives the value of TypeScript for %s', (_form, refused, sentence, advised) => {
    bothRefuse(textureKernel(refused, HELPERS), 'TS8099', sentence);
    for (const count of [1, 2, 3, 6])
      agreesWithJavaScript(textureKernel(`${advised} out[1] = g;`, HELPERS), { count });
  });

  it('names no literal for a value that is no scalar', () => {
    const sum = 'xs.reduce((s, x) => s + vec2f(wr(a, 0, x)), vec2f(1., 2.))';
    bothRefuse(
      textureKernel(`out[0] = (n > 2 ? ${sum} : vec2f(1.)).x;`),
      'TS8099',
      mayNotRun(ARRAY, 'writes "a"', { start: 'start' }),
    );
  });
});
