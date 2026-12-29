// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake, type BothHalves } from '../../../testing/both-halves.js';
import { expectValue, takeForm } from '../../../testing/direct-form.js';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const agreesOnTheValue = (body: string, before = ''): BothHalves =>
  agreesWithTypeScript(body, before, ['TS8083']);

const DECLARED = `class I { z: f32 = 4.; }
class V { v: f32 = 1.; i: I = new I(); a: array<f32, 2> = [1., 2.]; }
class W { p: f32 | undefined = 1.; i: i32 | undefined = 1; b: bool | undefined = true; v: V | undefined = new V();
  a: array<f32, 2> | undefined = [1., 1.]; t: f32 | null | undefined = 1.; u: f32 | bool | undefined = 1.; q: f32 = 1.; }
function pa(o: f32 | undefined): f32 { return o ?? 5.; }
function pb(b: f32, o: f32 | undefined): f32 { return b * 100. + (o ?? 5.); }
`;
const START = `const w = new W(); let k: f32 | undefined = 2.; let n = 0.;
const inc = (): f32 => { n = n + 1.; return n; };
w.p = 2.; w.i = 2; w.b = true; w.v = new V(); w.v.v = 2.; w.a = [2., 2.]; w.u = 2.; k = 2.;
`;
const clears = (limit: string): string =>
  `const cl = (): f32 => { if (w.q > ${limit}) { w.p = undefined; w.i = undefined; w.b = undefined; ` +
  'w.v = undefined; w.a = undefined; w.u = undefined; w.t = undefined; k = undefined; } return 1.; };\n';

const FORMS: readonly string[] = [
  'cl(); return w.v?.v ?? 5.;',
  'cl(); return w.v?.i.z ?? 5.;',
  'cl(); return w.v?.a[1] ?? 5.;',
  'cl(); return w.a?.[1] ?? 3.;',
  'cl(); return pa(w.v?.v);',
  'return pb(cl(), w.v?.v);',
  'cl(); const o = w.v?.v; return o ?? 5.;',
  'cl(); const o = w.v; return o?.v ?? 7.;',
  'cl(); const o = w.v; return (o ?? new V()).v;',
  'cl(); const o = w.a; return (o ?? [3., 3.])[1];',
  'cl(); const x = w.p ?? k; return x ?? 5.;',
  'cl(); const x = w.v?.v ?? w.p; return x ?? 5.;',
  'cl(); let x = 1.; x = w.p ?? k; return x ?? 5.;',
  'cl(); let g = 0.; while (pa(w.v?.v) === 5. && g < 3.) { g += 1.; } return g;',
  'cl(); return (w.q > 0. ? w.v?.v : 3.) ?? 5.;',
  'cl(); return (w.q > 0. ? k : 1.) === 0. ? 1. : 2.;',
  'cl(); return (w.q > 0. ? k : 3.) !== w.p ? 1. : 2.;',
  'cl(); return w.p === (w.q > 5. ? 1. : k) ? 1. : 2.;',
  'cl(); return (w.q > 5. ? -1 : w.i) === -1 ? 1. : 2.;',
  'cl(); return f32((w.q > 5. ? 1 + 1 : w.i) ?? 5);',
  'cl(); return (w.q > 5. ? null : k) ?? 5.;',
  'cl(); let g = 0.; while ((w.q > 5. ? -1 : w.i) === 2 && g < 3.) { g += 1.; } return g;',
  'cl(); return w.p === (w.v?.v ?? k) ? 1. : 2.;',
  'cl(); return (w.v?.v ?? k) === w.p ? 1. : 2.;',
  'cl(); return (w.v?.v ?? (w.p ?? k)) ?? 6.;',
  'cl(); const e = (w.p ?? k) as f32; return e ?? 6.;',
  'cl(); return w.v?.v ?? w.p ?? 5.;',
  'cl(); return w.v?.v === 2. ? 1. : 3.;',
  'cl(); return w.v?.v === undefined ? 1. : 3.;',
  'cl(); let g = 0.; while (g < 3. && (w.v?.v ?? 5.) > 4.) { g = g + 1.; } return g;',
  'cl(); let g = 0.; for (let i = 0; i < 3 && w.v?.v !== 2.; i++) { g = g + 1.; } return g;',
  'cl(); const h = k; return h ?? 5.;',
  'cl(); const h = k; const g = h; return g ?? 5.;',
  'cl(); const h = (w.p); return h ?? 5.;',
  'cl(); const h = w.p!; return h ?? 5.;',
  'cl(); const h = w.p as f32; return h ?? 5.;',
  'cl(); const h = w.q > 0. ? w.p : 3.; return h ?? 5.;',
  'cl(); const h = w.i; return f32(h ?? 5);',
  'cl(); const h = k; return h === undefined ? 3. : h;',
  'cl(); const h = k; return h === 0. ? 3. : 4.;',
  'cl(); const h = k; const f2 = (): f32 => h ?? 5.; return f2();',
  'cl(); const h = w.b; if (h) { n = 3.; } return (h ?? true) ? 1. + n : 2.;',
  'cl(); let h = k; const r = h ?? 5.; h = 3.; return r * 10. + (h ?? 6.);',
  'cl(); let h = 1.; h = k; return h ?? 5.;',
  'cl(); let h = w.i; h |= 4; return f32(h ?? 9);',
  'cl(); let h = w.i; h &= 3; return h === 0 ? 1. : 2.;',
  'cl(); let h = w.i; for (let i = 0; i < 3; i++) { h |= 1 << u32(i); } return f32(h ?? 9);',
  'cl(); [w.p, n] = [3., 1.]; const h = w.p; return h ?? 9.;',
  'cl(); [w.p, n] = [3., 1.]; return w.p === 3. ? 1. : 2.;',
  'cl(); [w.p, n] = [3., 1.]; return (n > 0. ? w.p : 1.) ?? 9.;',
  'cl(); let h = 1; h = w.i; return f32(h ?? 5);',
  'cl(); let h: i32 = 1; if (w.q > 0.) { h = w.i; } return f32(h ?? 5);',
  'let h = 1.; for (let i = 0; i < 3; i++) { h = k; if (i === 1) { cl(); } } return h ?? 5.;',
  'const h = k; cl(); return h ?? 5.;',
  'cl(); const h = k; { const h = 3.; n = h; } return n * 10. + (h ?? 5.);',
  'const z = new W(); cl(); z.p = w.p; return z.p ?? 5.;',
  'const z = new W(); cl(); z.a = w.a; return (z.a ?? [3., 3.])[1];',
  'cl(); return w.p === 0. ? 1. : 2.;',
  'cl(); return w.p !== 0. ? 1. : 2.;',
  'cl(); return 0. === w.p ? 1. : 2.;',
  'cl(); return w.i === 0 ? 1. : 2.;',
  'cl(); return k === 0. ? 1. : 2.;',
  'cl(); const r = w.p === inc(); return n * 10. + (r ? 1. : 2.);',
  'const r = w.p === cl() + 1.; return r ? 1. : 2.;',
  'const r = cl() + 1. === w.p; return r ? 1. : 2.;',
  'if (w.t !== undefined) { cl(); return w.t === undefined ? 3. : 4.; } return 9.;',
  'if (w.t !== undefined) { cl(); return w.t === null ? 3. : 4.; } return 9.;',
  'cl(); const x: f32 | bool = w.u ?? 7.; if (typeof x === "number") { return x; } return 9.;',
  'cl(); const x: f32 | bool = w.u ?? inc(); if (typeof x === "number") { return x * 10. + n; } return 9.;',
];

describe('a cleared optional reads as absent where the program asks for it', () => {
  for (const form of FORMS)
    for (const [limit, when] of [
      ['0.', 'clears'],
      ['5.', 'does not clear'],
    ] as const)
      it(`${form} when the call ${when}`, () => {
        agreesOnTheValue(START + clears(limit) + form, DECLARED);
      });

  for (const form of [
    'const h = k; return h === c.n ? 1. : 2.;',
    'const h = k; return h === null ? 1. : 2.;',
    'const h = k; return h === undefined ? 1. : 2.;',
    'const h = go ? k : 1.; return h === c.n ? 1. : 2.;',
    'let h = 1.; h = k; return h === null ? 1. : h === undefined ? 2. : 3.;',
    'let h = k; h = c.u; return h === null ? 1. : h === undefined ? 2. : 3.;',
    'return (go ? k : 1.) === c.n ? 1. : 2.;',
    'return (go ? k : 1.) !== c.n ? 1. : 2.;',
    'return (go ? k : 1.) === null ? 1. : 2.;',
    'return (go ? k : 1.) === undefined ? 1. : 2.;',
    'return (c.u ?? k) === null ? 1. : 2.;',
    'return (go ? c.u : k) === null ? 1. : 2.;',
    'return k === c.u ? 1. : 2.;',
    'c.u = 4.; return (c.u ?? k) === c.n ? 1. : 2.;',
    'const h = k ?? c.u; return h === undefined ? 1. : 2.;',
  ])
    for (const limit of ['0.', '5.'])
      it(`keeps null apart from undefined, over ${limit}: ${form}`, () => {
        agreesOnTheValue(
          'let k: f32 | null = 2.; const c = new N(); const go = c.q > 0.; k = 2.; c.n = 2.; c.u = 2.; ' +
            `const cl = (): void => { if (c.q > ${limit}) { k = null; c.n = null; c.u = undefined; } }; cl(); ${form}`,
          'class N { n: f32 | null = 1.; u: f32 | undefined = 1.; q: f32 = 1.; }\n',
        );
      });

  const LOST =
    'let k: f32 | undefined = 2.; const c = new M(); const go = c.q > 0.; k = 2.; c.p = 2.; let r = 0.; ' +
    'const cl = (): void => { if (c.q > LIMIT) { k = undefined; c.p = undefined; } }; cl(); ';
  const M =
    'class M { p: f32 | undefined = 1.; q: f32 = 1.; }\nclass Z { v: f32 = 1.; m(): f32 { return this.v; } }\nfunction id<T>(x: T): T { return x; }\n';
  for (const form of [
    'let h: f32; h = k; return h === c.p ? 1. : 2.;',
    'let h: f32; h = k; return h ?? 5.;',
    'let h: f32; if (go) { h = k; } else { h = 1.; } return h === c.p ? 1. : 2.;',
    'let h = 1.; for (let i = 0; i < 2; i++) { h = i > 0 ? k : 3.; } return h === c.p ? 1. : 2.;',
    'let h = 1.; for (let i = 0; i < 2; i++) { const g = k; h = g; } return h !== c.p ? 1. : 2.;',
    'let h = 1.; const m = c.p; h = m; return h ?? 5.;',
  ])
    for (const limit of ['0.', '5.'])
      it(`keeps the state of a local that takes the value later, over ${limit}: ${form}`, () => {
        agreesOnTheValue(LOST.replace('LIMIT', limit) + form, M);
      });

  for (const form of [
    'const l: array<f32, 2> = [k, 1.]; return l[0] === c.p ? 1. : 2.;',
    'return id(k) === c.p ? 1. : 2.;',
    'const g = () => k; return g() === c.p ? 1. : 2.;',
    'for (let h = k; go; ) { return h === c.p ? 1. : 2.; } return r;',
    'const z = new Z(); z.v = k; return z.v === c.p ? 1. : 2.;',
    'const z = new Z(); z.v = k; const h = z.v; return h === c.p ? 1. : 2.;',
    'const z = new Z(); z.v = k; const h = k; return h === z.v ? 1. : 2.;',
    'const z = new Z(); z.v = k; return (go ? k : 1.) === z.v ? 1. : 2.;',
    'const z = new Z(); z.v = k; return z.m() === c.p ? 1. : 2.;',
    'const z = new Z(); z.v = k; const { v } = z; return v === c.p ? 1. : 2.;',
    'const l: array<f32, 2> = [1., 1.]; l[0] = k; return l[0] === c.p ? 1. : 2.;',
    'const g = (x: f32): f32 => x; return g(k) === c.p ? 1. : 2.;',
    'const h = new H(k); return h.r() === c.p ? 1. : 2.;',
    'const h = k; r = h === undefined ? 1. : 2.; return r * 10. + (h !== c.p ? 1. : 2.);',
    'let z: Z | undefined = new Z(); const w = (): void => { if (c.q > 5.) { z = undefined; } }; z.v = k; w(); return z?.v === c.p ? 1. : 2.;',
    'const a = k; const b = a; let s: f32 | undefined = b; return s === c.p ? 1. : 2.;',
    'const z = new Z(); const d = new M(); z.v = k; const w = (): void => { c.p = undefined; d.p = z.v; }; c.p = 2.; d.p = 3.; w(); return d.p === c.p ? 1. : 2.;',
    'const z = new Z(); let s: f32 | undefined = 3.; z.v = k; const w = (): void => { c.p = undefined; s = z.m(); }; c.p = 2.; s = 3.; w(); return s === c.p ? 1. : 2.;',
    'const z = new Z(); const d = new M(); z.v = k; d.p = z.v; return d.p === c.p ? 1. : 2.;',
    'const z = new Z(); z.v = k; let s: f32 | undefined = z.v; return s === c.p ? 1. : 2.;',
    'const z = new Z(); z.v = k; let s: f32 | undefined = z.v; const h = k; return h !== s ? 1. : 2.;',
    'const z = new Z(); z.v = k; const l = [z]; for (const E of l) { return E.v === c.p ? 1. : 2.; } return 3.;',
    'const g = (x: f32): f32 => x; const m = g; return m(k) === c.p ? 1. : 2.;',
    'const h = k; const z = new Z(); z.v = k; return (h !== z.v) ? 1. : 2.;',
    'const z = new Z(); z.v = k; return w3(z.v) === (go ? k : 1.) ? 1. : 2.;',
  ])
    it(`compares the values where the other side holds no state: ${form}`, () => {
      agreesOnTheValue(
        LOST.replace('LIMIT', '0.') + form,
        `enum E { A, B }\n${M}class G { x: f32; constructor(a: f32) { this.x = a; } r(): f32 { return this.x; } }\nclass H extends G { }\n` +
          'function w3(x: f32): f32 { return x; }\n',
      );
    });

  for (const other of ['0.', '-0. + 0.', 'n0 * 1.', 'f32(0)'])
    it(`reads the state beside a literal or an operation: ${other}`, () => {
      agreesOnTheValue(
        `${LOST.replace('LIMIT', '0.')}const n0 = 0.; const h = k; ` +
          `return (c.p === ${other} ? 1. : 2.) + (${other} === h ? 10. : 20.);`,
        M,
      );
    });

  it.each([
    ['w.d?.x ?? 3.', 3],
    ['(w.m ?? mat2(3., 3., 3., 3.))[0].x', 3],
    ['o()', 3],
    ['z()', 3],
  ])('reads a cleared vector or matrix: %s', (tail, want) => {
    const module = `class W { d: vec2 | undefined = vec2(1.); m: mat2 | undefined = mat2(1., 1., 1., 1.); }
function f(): f32 {
  const w = new W(); w.d = vec2(2.); w.m = mat2(2., 2., 2., 2.);
  const cl = (): void => { w.d = undefined; w.m = undefined; };
  cl();
  const o = (): f32 => { w.d = vec2(2.); cl(); const c = w.d; return (c ?? vec2(3.)).x; };
  const z = (): f32 => { w.d = vec2(2.); cl(); const y = new W(); y.d = w.d; return (y.d ?? vec2(3.)).x; };
  return ${tail};
}`;
    expect(expectValue(takeForm('f()', '', module), 0.5)).toBe(want);
  });

  it('takes the declarations of unusual syntax beside a cleared copy', () => {
    agreesOnTheValue(
      `const xs: array<f32, 3> = [1., 2., 3.]; const [a, , c] = xs; ${START}${clears('0.')}` +
        'cl(); const $h = k; return ($h ?? 5.) + a + c + (w.v?.v ?? 7.);',
      DECLARED,
    );
  });

  it.each([
    'interface A { z: f32; }\nclass P implements A { z: f32 = 1.; }',
    'interface A { z: f32; }\ninterface B { y: f32; }\nclass P implements A, B { z: f32 = 1.; y: f32 = 1.; }',
    'abstract class A { z: f32 = 1.; }\nclass P extends A { y: f32 = 1.; }',
    'class A<T> { z: T; constructor(z: T) { this.z = z; } }\nclass P extends A<f32> { constructor() { super(1.); } }',
  ])('takes a class with a heritage clause beside a cleared field: %s', (declared) => {
    agreesOnTheValue(
      `${START}${clears('0.')}cl(); const o = new P(); return (w.p ?? 5.) + o.z;`,
      `${DECLARED}${declared}\n`,
    );
  });

  it('shows the type that TypeScript gives to the copy', () => {
    const halves = bothTake(`"use typeshade";
export function t(): f32 {
  let k: f32 | undefined = 2.;
  const cl = (): void => { k = undefined; };
  cl();
  const h = k;
  return h ?? 5.;
}`);
    expect(halves.hover('h = k')).toContain('h: f32');
    expect(halves.hover('h = k')).not.toContain('undefined');
  });
});

describe('a local that keeps the state of a value takes what its type takes', () => {
  const takes = (body: string): readonly string[] =>
    bothHalves(`"use typeshade";
class C { p: f32 | undefined = 1.; n: f32 | null = 1.; }
export function t(): f32 {
  let k: f32 | undefined = 2.; const c = new C(); c.p = 2.;
  const cl = (): void => { k = undefined; c.p = undefined; }; cl();
  ${body}
  return h ?? 5.;
}`).compiler;
  const unread = (name: string, type: string, test: string): string =>
    `typeshade TS8003: "${name}" is "${type}" here, and "=" takes an f32. Test it first, ` +
    `"if (${name} ${test})", or give the absent case a value, "${name} ?? 0.".`;

  it.each([
    [
      'let h = k; const w = (): void => { h = c.p; }; w();',
      unread('c.p', 'f32 | undefined', '!== undefined'),
    ],
    ['let h = k; h = c.n;', unread('c.n', 'f32 | null', '!== null')],
  ])('refuses an un-narrowed optional: %s', (body, sentence) => {
    expect(takes(body)).toEqual([sentence]);
  });

  it.each([
    'let h = k; h = undefined;',
    'let h: f32; h = k; h = undefined;',
    'let h = k; h = c.p !== undefined ? undefined : 1.;',
    'let h = k; h ??= undefined;',
    'let h = k; h ??= 3.;',
    'let h = k; h = true;',
  ])('refuses a value of another type: %s', (body) => {
    expect(takes(body)).toHaveLength(1);
    expect(takes(body)[0]).toStartWith('typeshade TS8003');
  });

  it('takes a narrowed optional and a number', () => {
    expect(takes('let h = k; h = c.p; h = 3.;')).toEqual([]);
  });

  it('names the range of a whole number that does not fit', () => {
    const said = bothHalves(`"use typeshade";
export function t(): f32 {
  let k: i32 | undefined = 2; const cl = (): void => { k = undefined; }; cl();
  let h = k; h = 2147483648;
  return f32(h ?? 5);
}`).compiler;
    expect(said).toEqual([
      'typeshade TS8003: The value has to fit: 2147483648 is outside i32, which holds ' +
        '-2147483648 to 2147483647 (§13).',
    ]);
  });

  it.each([
    'let h = k; h = h ?? w.p; return h ?? 5.;',
    'let h = k; h = h ?? undefined; return h ?? 5.;',
    'let h = k; h = h ?? mk(); return h ?? 5.;',
    'let h = k; h = h ?? w.t; return h ?? 5.;',
    'let h = k; let m = 0.; m = h ?? w.p; return (h ?? 5.) + m;',
    'const h = k; const m = h ?? w.p; return (h ?? 5.) + m;',
    'const h = k; return h ?? mk() ?? 7.;',
  ])('gives a plain value where the right side of ?? may be absent: %s', (form) => {
    agreesOnTheValue(
      START + clears('5.') + 'cl(); if (n > 5.) { w.p = undefined; w.t = null; } ' + form,
      `${DECLARED}function mk(): f32 | undefined { return undefined; }\n`,
    );
  });
});

describe('a choice whose right side may be absent, beside a value that lost its state', () => {
  it.each([
    'const s: f32 | undefined = k ?? (mk(false) ?? mk(true)); return s ?? 9.;',
    'return (k ?? w.t) === z.q ? 1. : 2.;',
    'const h = k; const s: f32 | undefined = (k as f32) ?? h; return s ?? 9.;',
  ])('reads the state of a declared optional: %s', (form) => {
    agreesOnTheValue(
      `${START}const z = new W();\n${clears('0.')}w.t = 4.; cl(); w.t = 4.; z.q = id(k); ${form}`,
      `${DECLARED}function id<T>(a: T): T { return a; }
function mk(b: bool): f32 | undefined { return b ? 6. : undefined; }\n`,
    );
  });

  const START_OF_CHOICE = `${START}const z = new W();\n${clears('0.')}cl(); const h = k; z.q = id(k); `;
  it.each([
    'return (h ?? w.p) === z.q ? 1. : 2.;',
    'return z.q !== (h ?? undefined) ? 1. : 2.;',
    'return (z.q > 1. ? 1. : h ?? w.p) === z.q ? 1. : 2.;',
    'return ((h ?? w.p) as f32) === z.q ? 1. : 2.;',
    'return ((k ?? h) as f32) === z.q ? 1. : 2.;',
    'return ((k ?? (w.p ?? k)) as f32) === z.q ? 1. : 2.;',
  ])('compares the values: %s', (form) => {
    agreesOnTheValue(START_OF_CHOICE + form, `${DECLARED}function id<T>(a: T): T { return a; }\n`);
  });

  it.each([
    'const h = ko; const m = h ?? w.o; return m.a;',
    'const h = ko; return (h ?? undefined).a;',
    'const h = k; const m = h ?? (mk(false) ?? mk(true)); return m;',
    'const h = k; return (h ?? st(true)) + 1.;',
    'const h = k; return (h! ?? st(true)) + 1.;',
    'const h = k; return (h as f32) ?? st(true) ?? 4.;',
    'const h = k; return h ?? undefined ?? null ?? st(true) ?? 4.;',
    'const h = k; const m = h ?? (w.n ?? null); return m;',
    'const h = k; const m = h ?? (w.q > 0. ? w.n : null); return m;',
  ])('takes the choice of a value that a call may have cleared: %s', (form) => {
    agreesOnTheValue(
      `const w = new Z(); let k: f32 | undefined = 2.; let ko: O | undefined = { a: 1., b: 2. };
const cl = (): void => { if (w.q > 5.) { k = undefined; ko = undefined; } }; cl(); ${form}`,
      `interface O { a: f32; b: f32; }
class Z { o: O | undefined = { a: 3., b: 4. }; n: f32 | null = 3.; q: f32 = 1.; }
function st(b: bool): f32 | null { return b ? 3. : null; }
function mk(b: bool): f32 | undefined { return b ? 6. : undefined; }\n`,
    );
  });
});

describe('a copy that hands its value to a declared optional', () => {
  const HANDED = [
    'cl(); const h = k; let s: f32 | undefined = h; z.p = id(k);',
    'cl(); const h = w.p; let s: f32 | undefined = 3.; s = h; z.p = id(k);',
    'cl(); const h = k; const s: f32 | undefined = same(h); const [a] = [k]; z.p = a;',
    'cl(); const h = k; const e = new W(); e.p = h; const s = e.p; const l = [k, 1.]; z.p = l[0];',
  ];
  for (const form of HANDED)
    for (const equal of ['s === z.p', 'z.p !== s'])
      it(`keeps the value that TypeScript gives: ${form} ${equal}`, () => {
        agreesOnTheValue(
          `${START}const z = new W();\n${clears('0.')}${form} return ${equal} ? 1. : 2.;`,
          `${DECLARED}function same(o: f32 | undefined): f32 | undefined { return o; }\nfunction id<T>(a: T): T { return a; }\n`,
        );
      });
});

describe('the operand beside an optional always runs', () => {
  for (const form of [
    'const r = p === inc(); return n * 10. + (r ? 1. : 2.);',
    'const r = p !== inc(); return n * 10. + (r ? 1. : 2.);',
    'const r = inc() === p; return n * 10. + (r ? 1. : 2.);',
    'for (let i = 0; i < 2 && p === inc(); i++) { } return n;',
    'while (p === inc()) { } return n;',
  ])
    for (const p of ['1.', 'undefined'])
      it(`${form} with ${p}`, () => {
        agreesOnTheValue(
          `let n = 0.; const inc = (): f32 => { n = n + 1.; return n; }; const w = new W(); let p: f32 | undefined = 3.; ` +
            `if (w.q > 0.) { p = ${p}; } ${form}`,
          DECLARED,
        );
      });
});

const CHOICE = `class K { v: f32 = 1.; }
class Y { ks: array<K, 2> | undefined = [new K(), new K()]; l: array<f32, 2> | undefined = [1., 2.]; q: f32 = 1.; o: K = new K();
  at(): array<f32, 2> { return this.l ?? [3., 4.]; } }
function rk(k: K, n: f32): f32 { return k.v * 10. + n; }
`;
const program = (body: string): string => `"use typeshade";
${CHOICE}
export function t(): f32 { const y = new Y(); const rs: array<K, 2> = [new K(), new K()]; let c = 0.;
${body}
}`;

describe('a choice that a later index or argument changes', () => {
  for (const eff of ['y.l = undefined;', 'y.l = [8., 9.];', 'c = c + 1.;'])
    it(`keeps the list that was there when the index runs ${eff}`, () => {
      agreesOnTheValue(
        `const y = new Y(); let c = 0.; const ix = (): i32 => { ${eff} return 1; }; y.l = [4., 5.]; ` +
          'return (y.l ?? [3., 4.])[ix()] + c;',
        CHOICE,
      );
    });

  const absent = (writer: string, choice: string, field: string): string =>
    `"${writer}" may write into the value that "${choice}" gives, and "${field}" may be absent. ` +
    `That is not supported yet: test it first, "if (${field} !== undefined)", and read "${field}" there.`;
  const WRITES_V = 'if (y.ks !== undefined) { y.ks[1].v = 9.; }';
  const WRITES_L = 'if (y.l !== undefined) { y.l[1] = 9.; }';
  it.each([
    [
      `const go = (): f32 => { ${WRITES_V} return 1.; }; return rk((y.ks ?? rs)[1], go());`,
      absent('go()', 'y.ks ?? rs', 'y.ks'),
    ],
    [
      `const go = (): f32 => { ${WRITES_V} return 1.; }; const h = (): K => (y.ks ?? rs)[1]; return rk(h(), go());`,
      absent('go()', 'y.ks ?? rs', 'y.ks'),
    ],
    [
      `const go = (): f32 => { ${WRITES_V} return 1.; }; const h = (): K => (y.ks ?? rs)[1]; const g = (): K => h(); return rk(g(), go());`,
      absent('go()', 'y.ks ?? rs', 'y.ks'),
    ],
    [
      `const ix = (): i32 => { ${WRITES_L} return 1; }; return (y.l ?? [3., 4.])[ix()];`,
      absent('ix()', 'y.l ?? [3., 4.]', 'y.l'),
    ],
    [
      `const ix = (): i32 => { ${WRITES_L} return 1; }; return y.at()[ix()];`,
      absent('ix()', 'this.l ?? [3., 4.]', 'this.l'),
    ],
    [
      `(y.l ?? [3., 4.]).forEach((e) => { ${WRITES_L} c = c + e; }); return c;`,
      absent(`(e) => { ${WRITES_L} c = c + e; }`, 'y.l ?? [3., 4.]', 'y.l'),
    ],
  ])('refuses a write into it: %s', (body, sentence) => {
    bothRefuse(program(body), 'TS8099', sentence);
  });

  it.each([
    [
      'class R { x: u32 = u32(1); next(): i32 { this.x = this.x + u32(2); return i32(this.x % u32(2)); } }',
      '(v ?? vec2(4., 5.))[r.next()]',
      3,
    ],
    [
      'class R { n: array<i32, 2> = [0, 0]; next(): i32 { this.n[1] = this.n[1] + 1; return this.n[1]; } }',
      '(v ?? vec2(4., 5.))[r.next()]',
      3,
    ],
  ])('takes an index that writes another object beside a vector: %s', (declared, read, want) => {
    const module = `${declared}\nfunction pick(v: vec2 | undefined, r: R): f32 { return ${read}; }`;
    expect(expectValue(takeForm('pick(vec2(2., 3.), new R())', '', module), 0.5)).toBe(want);
  });

  it('reads a component from before the index that writes it, where the object has the name of the component', () => {
    const module = `class Y { d: vec2 | undefined = vec2(1.); }
function f(): f32 { const y = new Y(); const ix = (): i32 => { if (y.d !== undefined) { y.d.y = 9.; } return 1; };
  y.d = vec2(4., 5.); return (y.d ?? vec2(3.))[ix()]; }`;
    expect(expectValue(takeForm('f()', '', module), 0.5)).toBe(5);
  });

  it('takes an index that writes another object beside a vector member of the choice', () => {
    const module = `class R { x: i32 = 0; next(): i32 { this.x = this.x + 1; return this.x; } }
class B { d: vec2 = vec2(6., 7.); }
class H { b: B | undefined = new B(); }
function pick(h: H, r: R): f32 { return (h.b ?? new B()).d[r.next()]; }`;
    expect(expectValue(takeForm('pick(new H(), new R())', '', module), 0.5)).toBe(7);
  });

  it('takes an index that writes another field of the class', () => {
    agreesOnTheValue(
      'const q = new Q(); const nx = (): i32 => { q.b = 3.; return 1; }; return pick(q, nx()) + (q.o ?? new P()).e[nx()];',
      'class P { b: f32 = 1.; e: array<f32, 2> = [1., 2.]; }\nclass Q { b: f32 = 1.; o: P | undefined = new P(); }\n' +
        'function pick(q: Q, i: i32): f32 { return (q.o ?? new P()).e[i]; }\n',
    );
  });

  it('takes a method whose name a function that gives no choice shares', () => {
    agreesOnTheValue(
      `const y = new Y(); const rs: array<K, 2> = [new K(), new K()]; const go = (): f32 => { ${WRITES_V} return 1.; }; ` +
        'const at = (): K => rs[1]; const l = y.at(); return rk(at(), go()) + l[0];',
      CHOICE,
    );
  });

  it('takes the remedy that the sentence names', () => {
    agreesOnTheValue(
      `const y = new Y(); const ix = (): i32 => { ${WRITES_L} return 1; }; if (y.l !== undefined) { return y.l[ix()]; } return 4.;`,
      CHOICE,
    );
  });
});
