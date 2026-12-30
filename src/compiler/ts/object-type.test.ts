// Verifies: Rule 7.10, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { engineRuns, typescriptValue } from '../../testing/typescript-value.js';

const RUNS = [0.5, 0.8, 2.5];
const SHIMS = {
  vec2: (x: number, y: number) => ({ x, y }),
  i32: Math.trunc,
  f32: Math.fround,
  max: Math.max,
};

interface Held {
  readonly type: string;
  readonly start: string;
  readonly one: string;
  readonly other: string;
  readonly shown: string;
  readonly before?: string;
}

const VALUES: readonly Held[] = [
  {
    type: 'boolean | f32',
    start: 'true',
    one: '(x > 1. ? true : x)',
    other: '5.',
    shown: "typeof u === 'number' ? u : (u ? 50. : 70.)",
  },
  { type: 'i32 | f32', start: '1.', one: 'i32(3)', other: 'x', shown: 'f32(u) + 2.' },
  {
    type: 'vec2 | f32',
    start: '1.',
    one: 'x',
    other: 'vec2(7., x)',
    shown: "typeof u === 'number' ? u : u.x + u.y * 3. + 90.",
  },
  {
    type: 'K | f32',
    start: '1.',
    one: 'x',
    other: 'later()',
    shown: "typeof u === 'number' ? u : (u === 'a' ? 100. : 200.)",
    before: "type K = 'a' | 'b';\nfunction later(): K { return 'b'; }\n",
  },
  {
    type: 'boolean | f32 | undefined',
    start: 'true',
    one: 'x',
    other: 'undefined',
    shown: "u === undefined ? 300. : (typeof u === 'number' ? u : (u ? 50. : 70.))",
  },
  {
    type: 'boolean | f32 | null',
    start: '1.',
    one: 'x',
    other: 'null',
    shown: "u === null ? 300. : (typeof u === 'number' ? u : (u ? 50. : 70.))",
  },
  {
    type: 'f32 | undefined',
    start: '1.',
    one: 'x',
    other: 'undefined',
    shown: 'u === undefined ? 300. : u',
  },
  {
    type: 'vec2 | undefined',
    start: 'vec2(1., 2.)',
    one: 'vec2(x, 2.)',
    other: 'undefined',
    shown: 'u === undefined ? 300. : u.x + 3. * u.y',
  },
  {
    type: 'F',
    start: 'twice',
    one: 'plus(x)',
    other: 'plus(9.)',
    shown: 'u(10.)',
    before: `type F = (a: f32) => f32;
function twice(a: f32): f32 { return a * 2.; }
function plus(b: f32): F { return (a: f32): f32 => a + b; }
`,
  },
];

const declared = ({ type, start, other, shown, before }: Held): string => `"use typeshade";
${before ?? ''}type T = ${type};
class H {
  r: T = ${start};
  l: array<T, 2> = [${start}, ${start}];
  put(x: f32): void { this.r = ${other}; }
  get(): T { return this.r; }
  swap(x: f32): T { const q = this.r; this.put(x); return q; }
}
class W { h: H = new H(); }
class M { r: T; constructor(r: T) { this.r = r; } }
interface P { r: T; n: f32; }
function rd(u: T): f32 { return ${shown}; }
function up(h: H, x: f32): void { h.r = ${other}; }
function same(q: T): T { return q; }
function local(q: T, x: f32): f32 { q = ${other}; return rd(q); }
function beside(h: H, q: T, x: f32): f32 { h.r = ${other}; return rd(q); }
function pattern({ r }: H, x: f32): f32 { r = ${other}; return rd(r); }
`;

const HOLDER = 'const h = new H(); h.r = ONE;';
const BOTH = 'return rd(q) + 9. * rd(h.r);';

const FORMS: readonly (readonly [string, string])[] = [
  ['a const of a field', `${HOLDER} const q = h.r; h.r = OTHER; ${BOTH}`],
  ['a const before a call that writes', `${HOLDER} const q = h.r; up(h, x); ${BOTH}`],
  ['a const before a method that writes', `${HOLDER} const q = h.r; h.put(x); ${BOTH}`],
  ['a let that stays', `${HOLDER} let q = h.r; h.r = OTHER; ${BOTH}`],
  ['a let with a type, assigned again', `${HOLDER} let q: T = h.r; q = OTHER; ${BOTH}`],
  ['a name of a variable', 'let r: T = ONE; const q = r; r = OTHER; return rd(q) + 9. * rd(r);'],
  ['a name of a name', `${HOLDER} const p = h.r; const q = p; h.r = OTHER; ${BOTH}`],
  [
    'a name of a field of a second name',
    `${HOLDER} const g = h; const q = g.r; h.r = OTHER; ${BOTH}`,
  ],
  [
    'a closure that writes the place',
    `${HOLDER} const go = (): void => { h.r = OTHER; }; const q = h.r; go(); ${BOTH}`,
  ],
  [
    'a closure that reads the name',
    `${HOLDER} const q = h.r; const go = (): f32 => rd(q); h.r = OTHER; return go();`,
  ],
  [
    'a name in a loop',
    `${HOLDER} let o = 0.; for (let i = 0; i < 3; i++) { const q = h.r; h.r = OTHER; o = o * 2. + rd(q); } return o;`,
  ],
  [
    'an element whose index changes',
    'const a: array<T, 2> = [ONE, OTHER]; let i = 0; const q = a[i]; i = 1; a[0] = OTHER; return rd(q) + 9. * rd(a[i]);',
  ],
  [
    'a name of a field of an object that is replaced',
    'const w = new W(); w.h.r = ONE; const q = w.h.r; w.h = new H(); return rd(q) + 9. * rd(w.h.r);',
  ],
  [
    'a for…of name over a list that the body writes',
    'const a: array<T, 2> = [ONE, ONE]; let o = 0.; for (const q of a) { a[0] = OTHER; o = o * 9. + rd(q); } return o;',
  ],
  [
    'a for…of let that the body writes',
    'const a: array<T, 2> = [ONE, OTHER]; let o = 0.; for (let q of a) { o += rd(q); q = OTHER; o += rd(q); } return o + 9. * rd(a[0]);',
  ],
  [
    'a for…of name that a closure reads',
    'const a: array<T, 2> = [ONE, OTHER]; let o = 0.; for (const q of a) { const go = (): f32 => rd(q); a[0] = OTHER; o += go(); } return o;',
  ],
  [
    'names of a list pattern',
    'const a: array<T, 2> = [ONE, OTHER]; const [r, s] = a; a[0] = OTHER; a[1] = ONE; return rd(r) + 9. * rd(s);',
  ],
  ['a name of an object pattern', `${HOLDER} const { r: q } = h; h.r = OTHER; ${BOTH}`],
  [
    'a name of a nested pattern',
    'const w = new W(); w.h.r = ONE; const { h: { r } } = w; w.h.r = OTHER; return rd(r);',
  ],
  ['a destructured parameter', `${HOLDER} return pattern(h, x) + 9. * rd(h.r);`],
  ['a parameter that the function writes', `${HOLDER} return local(h.r, x) + 9. * rd(h.r);`],
  ['a parameter beside its object', `${HOLDER} return beside(h, h.r, x) + 9. * rd(h.r);`],
  ['a result of a method', `${HOLDER} const q = h.get(); h.r = OTHER; ${BOTH}`],
  ['a result that a method replaced', `${HOLDER} const q = h.swap(x); ${BOTH}`],
  [
    'a function that gives back its parameter',
    `${HOLDER} const q = same(h.r); h.r = OTHER; ${BOTH}`,
  ],
  [
    'an element of an array',
    `${HOLDER} const a: array<T, 2> = [h.r, h.r]; a[1] = OTHER; a[0] = h.r; h.r = OTHER; return rd(a[0]) + 9. * rd(a[1]);`,
  ],
  [
    'fill',
    'let r: T = ONE; const a: array<T, 2> = [OTHER, OTHER]; a.fill(r); a[0] = OTHER; return rd(a[0]) + 9. * rd(a[1]) + rd(r);',
  ],
  [
    'slice',
    'const a: array<T, 2> = [ONE, OTHER]; const b = a.slice(); a[0] = OTHER; b[1] = ONE; return rd(b[0]) + 9. * rd(a[1]);',
  ],
  [
    'a field of a literal',
    `${HOLDER} const p: P = { r: h.r, n: 1. }; h.r = OTHER; return rd(p.r);`,
  ],
  [
    'a spread of an object that holds it',
    'const o: P = { r: ONE, n: 2. }; const p: P = { ...o, n: 1. }; o.r = OTHER; return rd(p.r) + 9. * rd(o.r);',
  ],
  [
    'a constructor argument',
    `${HOLDER} const m = new M(h.r); h.r = OTHER; return rd(m.r) + 9. * rd(h.r);`,
  ],
  [
    'a swap of elements',
    'const a: array<T, 2> = [ONE, OTHER]; [a[0], a[1]] = [a[1], a[0]]; return rd(a[0]) + 9. * rd(a[1]);',
  ],
  [
    'a conditional',
    `${HOLDER} const g = new H(); const q = x > .6 ? h.r : g.r; h.r = OTHER; g.r = OTHER; ${BOTH}`,
  ],
];

const written = (body: string, { one, other }: Held): string =>
  body.replace(/\bONE\b/g, one).replace(/\bOTHER\b/g, other);

function runsAsTypeScript(source: string): void {
  const { module } = bothTake(source).result;
  for (const x of RUNS) {
    const want = typescriptValue(source, 'f', [x], SHIMS);
    for (const { value } of engineRuns(module!, 'f', [x])) expect(value).toBeCloseTo(want, 2);
  }
}

describe('a value that a struct holds is a value of its own under each name', () => {
  for (const held of VALUES)
    for (const [form, body] of FORMS)
      it(`${held.type}: ${form}`, () => {
        runsAsTypeScript(
          `${declared(held)}export function f(x: f32): f32 { ${written(body, held)} }\n`,
        );
      });
});

const BF = VALUES[0]!;

describe('a name that is tested afterwards', () => {
  it.each([
    [`${HOLDER} const q = h.r; if (typeof q === 'number') { h.r = true; return q; } return 9.;`],
    [`${HOLDER} const q = h.r; h.put(x); return typeof q === 'number' ? q : 30.;`],
    [
      `${HOLDER} if (typeof h.r === 'number') { const q = h.r; h.r = 7.; return q + rd(h.r); } return 9.;`,
    ],
  ])('keeps the value that it took: %s', (body) => {
    runsAsTypeScript(`${declared(BF)}export function f(x: f32): f32 { ${written(body, BF)} }\n`);
  });
});

describe('a union with an object', () => {
  const MIXED = `"use typeshade";
class C { v: f32 = 3.; }
class H { u: f32 | C = 1.; }
function shown(u: f32 | C): f32 { return typeof u === 'number' ? u : u.v; }
`;
  const PUTS =
    '"q" names "h.u", and this statement puts another value there while "q" is still used. ' +
    'That is not supported yet (change 0142, stage 2). Read what you need from "q" before this statement.';

  it('stays the object that its place names', () => {
    const body = 'const h = new H(); const q = h.u; h.u = 5.; return shown(q) + x;';
    bothRefuse(`${MIXED}export function f(x: f32): f32 { ${body} }\n`, 'TS8099', PUTS);
  });

  it('shows a write through a second name', () => {
    runsAsTypeScript(`${MIXED}export function f(x: f32): f32 {
  const h = new H(); h.u = new C(); const q = h.u; if (typeof q !== 'number') { q.v = x; }
  return shown(h.u);
}\n`);
  });

  it('is shared through a struct that holds a union of values', () => {
    runsAsTypeScript(
      `${declared(BF)}export function f(x: f32): f32 { const w = new W(); const g = w.h; g.r = x; return rd(w.h.r); }\n`,
    );
  });
});

describe('the emitted text', () => {
  it('reads the place where nothing writes it while the name lives', () => {
    const body = 'const h = new H(); h.r = x; const q = h.r; return rd(q);';
    const { wgsl } = bothTake(`${declared(BF)}export function f(x: f32): f32 { ${body} }\n`).result;
    expect(wgsl).toContain('return rd_function(&h.r);');
  });
});
