// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';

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
    'let k: f32 | undefined = 2.; const up = (): void => { k = 3.; }; up(); return p(k) + k;',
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

const FIELDS = `class V { v: f32 = 1.; a: array<f32, 2> = [1., 2.]; }
class F { p: f32 | undefined = 1.; i: i32 | undefined = 1; u: u32 | undefined = 1; b: bool | undefined = true;
  n: f32 | null = 1.; m: f32 | null | undefined = 1.; o: V | undefined = new V(); q: f32 = 3.; }
class N { w: F = new F(); }
function pa(o: f32 | undefined): f32 { return o ?? 5.; }
function add(a: f32, b: f32): f32 { return a * 10. + b; }
`;
const COUNT = 'let c = 0.; const inc = (): f32 => { c = c + 1.; return c; }; ';

const NULLISH: readonly (readonly [string, string, string, string])[] = [
  ['an f32', 'p', '2.', 'return w.p ?? 19.;'],
  ['a whole number for an f32', 'p', '2.', 'return w.p ?? 19;'],
  ['an i32', 'i', '2', 'return f32(w.i ?? 7);'],
  ['a constant with no type for a u32', 'u', '2', 'const z = 40; return f32(w.u ?? z);'],
  ['a bool', 'b', 'false', 'return (w.b ?? true) ? 1. : 2.;'],
  ['parentheses', 'p', '2.', 'return (w.p) ?? (19.);'],
  ['an operand', 'p', '2.', 'return (w.p ?? 19.) * 2. + 1.;'],
  ['an optional argument', 'p', '2.', 'return pa(w.p ?? 19.);'],
  ['an optional local', 'p', '2.', 'const k: f32 | undefined = w.p ?? 19.; return k ?? 3.;'],
  ['a chain', 'p', '2.', 'return w.p ?? w.q ?? 19.;'],
  ['a nested ??', 'p', '2.', 'return w.p ?? (w.p ?? (w.p ?? 19.));'],
  [
    'a right side that counts',
    'p',
    '2.',
    `${COUNT}return (w.p ?? inc()) * 100. + c * 10. + inc();`,
  ],
  [
    'a condition that counts',
    'p',
    '2.',
    `${COUNT}const r = w.q > 100. && (w.p ?? inc()) > 0.; return c + (r ? 10. : 20.);`,
  ],
  [
    'a loop that counts',
    'p',
    '2.',
    `${COUNT}let x = 0.; while (x < (w.p ?? inc()) && x < 9.) { x = x + 1.; } return x + c * 100.;`,
  ],
  [
    'a call after it that clears the field',
    'p',
    '2.',
    'const z = (): f32 => { w.p = undefined; return 3.; }; return add(w.p ?? 19., z()) + (w.p ?? 7.) * 100.;',
  ],
  [
    'a call after it that sets the field',
    'p',
    '2.',
    'const z = (): f32 => { w.p = 6.; return 3.; }; return add(w.p ?? 19., z()) + (w.p ?? 7.) * 100.;',
  ],
  [
    'the bound of a loop',
    'i',
    '3',
    'let x = 0.; for (let j = 0; j < (w.i ?? 5); j++) { x = x + 1.; } return x;',
  ],
  ['an index', 'i', '1', 'const xs: array<f32, 3> = [10., 20., 30.]; return xs[w.i ?? 2];'],
  ['=== undefined', 'p', '2.', 'return w.p === undefined ? 5. : 6.;'],
  ['!== undefined and a read', 'p', '2.', 'if (w.p !== undefined) { return w.p; } return 9.;'],
  ['== null', 'p', '2.', 'return w.p == null ? 5. : 6.;'],
  [
    '=== null of three states',
    'm',
    '2.',
    'return (w.m === null ? 5. : 6.) + (w.m === undefined ? 50. : 60.);',
  ],
  ['=== of a value', 'i', '2', 'return w.q > 100. && w.i === 2 ? 1. : 2.;'],
];

describe('a scalar field that a call set after it was narrowed keeps its state (issue 3190)', () => {
  for (const [label, field, value, tail] of NULLISH)
    for (const [state, write] of [
      ['cleared', `w.${field} = undefined;`],
      ['kept', 'w.q = 8.;'],
    ] as const)
      it(`${label}, ${state}`, () => {
        agreesWithTypeScript(
          `const w = new F(); w.${field} = ${value}; const cl = (): void => { ${write} }; cl(); ${tail}`,
          FIELDS,
        );
      });

  it('null, a longer path and a field that a test narrowed', () => {
    for (const body of [
      'const w = new F(); w.n = 2.; const cl = (): void => { w.n = null; }; cl(); return w.n ?? 19.;',
      'const g = new N(); g.w.p = 2.; const cl = (): void => { g.w.p = undefined; }; cl(); return g.w.p ?? 19.;',
      'const w = new F(); const cl = (): void => { w.p = undefined; }; if (w.p !== undefined) { cl(); return w.p ?? 19.; } return 3.;',
    ])
      agreesWithTypeScript(body, FIELDS);
  });
});

const NAMED: readonly (readonly [string, string])[] = [
  ['a let', 'w.u = 2; let k = 0; const r = w.u ?? k; k = k - 1; return f32(k);'],
  ['an element', 'w.u = 2; const xs = [3, 5]; const r = w.u ?? xs[0]; return f32(xs[0] - xs[1]);'],
  ['a product', 'w.i = 2; let k = 100000; const r = w.i ?? k; k = k * k; return f32(k);'],
  ['a half', 'w.i = 2; const k = 7; return f32(w.i ?? k) + k / 2;'],
  ['a write of a fraction', 'w.i = 2; let k = 7; const r = w.i ?? k; k = k * .5; return k;'],
  [
    'a counter',
    'w.i = 2; let r = 0.; for (let j = 0; j < 3; j += 0.5) { r += f32(w.i ?? j); } return r;',
  ],
  [
    'the value of a constant',
    'w.i = 2; const cl = (): void => { w.i = undefined; }; cl(); const k = 7; return f32(w.i ?? k) + k / 2;',
  ],
  [
    'two whole numbers',
    'w.u = 2; const cl = (): void => { w.u = undefined; }; cl(); return f32(w.u ?? (w.q > 5. ? 7 : 3));',
  ],
];

describe('a number with no type on the right side of ?? keeps the type of its other uses', () => {
  for (const [label, body] of NAMED)
    it(`${label}`, () => {
      agreesWithTypeScript(`const w = new F(); ${body}`, FIELDS);
    });
});

describe('a narrowed object, list or vector on the left of ?? is the field itself', () => {
  it('sees a write that runs after it', () => {
    agreesWithTypeScript(
      'const w = new F(); w.o = new V(); const go = (): i32 => { if (w.o !== undefined) { w.o.a[1] = 8.; } return 1; }; return (w.o ?? new V()).a[go()];',
      FIELDS,
    );
  });

  it('is the vector from before a write that runs after it', () => {
    const { result } = bothTake(
      '"use typeshade";\nclass D { d: vec2 | undefined = vec2(1.); }\n' +
        'export function f(): f32 { const w = new D(); w.d = vec2(1.); ' +
        'const ix = (): i32 => { if (w.d !== undefined) { w.d.y = 9.; } return 1; }; ' +
        'return (w.d ?? vec2(3.))[ix()]; }\n',
    );
    expect(compileModule(result.module).fns['f']!()).toBe(1);
  });
});
