// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const DECLARED = `class V { v: f32 = 1.; }
class W { o: f32 | undefined = 1.; }
interface R { a: f32 | undefined; b: f32 }
function p(o: f32 | undefined): f32 { return o ?? 5.; }
function pb(o: f32 | undefined): f32 { return (o ?? 7.) * 2.; }
function pv(o: V | undefined): f32 { return o?.v ?? 5.; }
function pn(o: f32 | null | undefined): f32 { return o === null ? 7. : o === undefined ? 8. : o; }
function ou(a?: f32): f32 { return a ?? 9.; }
function rn(a?: f32): f32 | null { return a ?? null; }
function ru(a: f32 | null): f32 | undefined { return a ?? undefined; }
function pr(r: R): f32 { return (r.a ?? 5.) + r.b; }
function q(): f32 | undefined { let k: f32 | undefined = 2.; const cl = (): void => { k = undefined; }; cl(); return k; }
`;
const UNSET = 'let k: f32 | undefined = 2.; const cl = (): void => { k = undefined; }; cl(); ';

const PASSED: readonly (readonly [string, string])[] = [
  [
    'an integer field on the left of ??, beside a written integer',
    'const w: { i: i32 | undefined } = { i: 1 }; w.i = 2; const cl = (): void => { w.i = undefined; }; cl(); return f32(w.i ?? 7) + f32(w.i ?? 3 + 4) * 10.;',
  ],
  [
    'a value with no null, where undefined is expected',
    'const xs: array<f32 | null, 2> = [1., null]; const u = xs[0]; if (u === null) { return 1.; } return ou(u);',
  ],
  [
    'the result of ??, null for undefined and undefined for null',
    'return (rn(2.) ?? 3.) + (rn() ?? 4.) * 10. + (ru(null) ?? 5.) * 100. + (ru(6.) ?? 7.) * 1000.;',
  ],
  ['an argument', `${UNSET}return p(k);`],
  [
    'an argument of a held function',
    `${UNSET}const h: (o: f32 | undefined) => f32 = k === undefined ? p : pb; return h(k);`,
  ],
  ['a local with a type', `${UNSET}const h: f32 | undefined = k; return h ?? 5.;`],
  ['an assignment', `${UNSET}let h: f32 | undefined = 1.; h = k; return h ?? 5.;`],
  ['a result', 'return q() ?? 5.;'],
  ['an arm of a ?:', `${UNSET}const h = k === undefined ? k : undefined; return h ?? 5.;`],
  ['the right side of ??', `${UNSET}const m: f32 | undefined = undefined; return p(m ?? k);`],
  ['a field of a literal', `${UNSET}return pr({ a: k, b: 1. });`],
  [
    'an element',
    `${UNSET}const l: array<f32 | undefined, 2> = [k, 1.]; return (l[0] ?? 5.) + (l[1] ?? 6.);`,
  ],
  [
    'a field that a function sets',
    'const w = new W(); w.o = 2.; const cl = (): void => { w.o = undefined; }; cl(); return p(w.o);',
  ],
  [
    'the left side of ??, of a field',
    'const w = new W(); w.o = 2.; const cl = (): void => { w.o = undefined; }; cl(); return w.o ?? 5.;',
  ],
  [
    'a test of a field',
    'const w = new W(); w.o = 2.; const cl = (): void => { w.o = undefined; }; cl(); return w.o === undefined ? 5. : 6.;',
  ],
  [
    'an object',
    'let k: V | undefined = new V(); const cl = (): void => { k = undefined; }; cl(); return pv(k);',
  ],
  ['a wider type', `${UNSET}return pn(k);`],
  [
    'null',
    'let k: f32 | null | undefined = 2.; const cl = (): void => { k = null; }; cl(); return pn(k);',
  ],
  [
    'a narrower type',
    'let k: f32 | null | undefined = 2.; const cl = (): void => { k = undefined; }; cl(); return p(k);',
  ],
  [
    'after a test',
    'let k: f32 | undefined = 2.; const cl = (): void => { k = undefined; }; if (k !== undefined) { cl(); return p(k); } return 1.;',
  ],
  [
    'a value that is still there',
    'let k: f32 | undefined = 2.; const cl = (): void => { k = 3.; }; cl(); return p(k) + k;',
  ],
  [
    'each turn of a loop',
    'let s = 0.; let k: f32 | undefined = 2.; const cl = (): void => { k = undefined; }; for (let i = 0; i < 3; i++) { k = f32(i); if (i > 0) { cl(); } s = s * 10. + p(k); } return s;',
  ],
];

const LIST =
  'const w: { a: array<f32, 2> | undefined } = { a: [5., 6.] }; if (w.a === undefined) { return 0.; } ';

const KEPT: readonly (readonly [string, string])[] = [
  [
    'a list on the left of ??, which a later index writes',
    `${LIST}const ix = (): u32 => { if (w.a !== undefined) { w.a[1] = 8.; } return 1; }; return (w.a ?? [1., 2.])[ix()];`,
  ],
  [
    'a list on the left of ?? in a for...of',
    `${LIST}let s = 0.; for (const q of w.a ?? [1., 2.]) { s = s * 10. + q; } return s;`,
  ],
  [
    'beside a call in ===',
    'let c = 0.; const inc = (): f32 => { c += 1.; return c; }; const w = new W(); w.o = 2.; const cl = (): void => { w.o = undefined; }; cl(); const r = w.o === inc(); return c * 10. + (r ? 1. : 2.);',
  ],
  [
    'beside a written integer',
    'const w: { i: i32 | undefined } = { i: 1 }; if (w.i === undefined) { return 0.; } return w.i === 1 ? 5. : 6.;',
  ],
  [
    'under ?.',
    'const w: { v: V | undefined } = { v: new V() }; if (w.v === undefined) { return 0.; } return w.v?.v;',
  ],
  [
    'on the left of ?? undefined',
    'const w = new W(); w.o = 2.; const z: f32 = w.o ?? undefined; return z;',
  ],
];

describe('an optional that a call set after it was narrowed keeps its state (issue 3054)', () => {
  for (const [label, body] of PASSED)
    it(`${label}`, () => {
      agreesWithTypeScript(body, DECLARED);
    });

  for (const [label, body] of KEPT)
    it(`leaves a narrowed field a value: ${label}`, () => {
      agreesWithTypeScript(body, DECLARED);
    });
});
