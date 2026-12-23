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
function pr(r: R): f32 { return (r.a ?? 5.) + r.b; }
function q(): f32 | undefined { let k: f32 | undefined = 2.; const cl = (): void => { k = undefined; }; cl(); return k; }
`;
const UNSET = 'let k: f32 | undefined = 2.; const cl = (): void => { k = undefined; }; cl(); ';

const PASSED: readonly (readonly [string, string])[] = [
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

describe('an optional that a call set after it was narrowed keeps its state (issue 3054)', () => {
  for (const [label, body] of PASSED)
    it(`${label}`, () => {
      agreesWithTypeScript(body, DECLARED);
    });
});
