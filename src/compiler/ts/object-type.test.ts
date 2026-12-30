// Verifies: Rule 7.10, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { engineRuns, typescriptValue } from '../../testing/typescript-value.js';
import { compile } from './compile.js';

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

describe('an optional function that another path clears', () => {
  const start = `"use typeshade";
type F = (a: f32) => f32;
type T = F | undefined;
function twice(a: f32): f32 { return a * 2.; }
function plus(b: f32): F { return (a: f32): f32 => a + b; }
function rd(u: T): f32 { return u === undefined ? 300. : u(10.); }
class H {
  r: T = undefined;
  s: T = twice;
  clear(): void { this.r = undefined; }
  get gone(): f32 { this.r = undefined; return 1.; }
  set off(v: f32) { this.r = undefined; }
}
function cleared(h: H): void { h.r = undefined; }
function again(h: H): void { h.s = undefined; }
export function f(x: f32): f32 { const h = new H(); h.r = plus(x); `;
  const CLEARS = [
    ['a second name', 'const g = h; g.r = undefined;'],
    ['a closure', 'const go = (): void => { h.r = undefined; }; go();'],
    ['a getter', 'const y = h.gone;'],
    ['a setter of a second name', 'const g = h; g.off = 1.;'],
    ['a method of a second name', 'const g = h; g.clear();'],
    ['a call with a second name', 'const g = h; cleared(g);'],
    ['a call with the name', 'cleared(h);'],
    ['one branch', 'const g = h; if (x > 1.) { g.r = undefined; }'],
  ] as const;
  const NAMES = [
    ['a const', 'const q = h.r; return rd(q);'],
    ['a const before a write', 'const q = h.r; h.r = plus(x); return rd(q) + 9. * rd(h.r);'],
    ['a let', 'let q = h.r; return rd(q);'],
    ['a let that is assigned later', 'let q = h.r; const o = rd(q); q = twice; return o + rd(q);'],
    ['a name of a name', 'const p = h.r; const q = p; return rd(q);'],
    ['a pattern', 'const { r: q } = h; return rd(q);'],
    ['a conditional', 'const q = x > .6 ? h.r : h.s; return rd(q);'],
    ['a default', 'const q = h.r; return rd(q ?? twice);'],
    ['a test before a call', 'const q = h.r; return q === undefined ? 4. : q(x);'],
    ['a closure that reads the name', 'const q = h.r; const ask = (): f32 => rd(q); return ask();'],
    ['a store in a field', 'const q = h.r; h.s = q; return rd(h.s);'],
  ] as const;
  for (const [by, clear] of CLEARS)
    for (const [name, body] of NAMES)
      it(`keeps its absent state: ${name}, cleared by ${by}`, () => {
        runsAsTypeScript(`${start}${clear} ${body} }\n`);
      });

  it.each([
    [
      'let u: T = plus(x); const go = (): void => { u = undefined; }; go(); const q = u; return rd(q);',
    ],
    [
      'if (h.s !== undefined) { const g = h; g.s = undefined; const q = h.s; return rd(q); } return 1.;',
    ],
    ['if (h.s !== undefined) { again(h); const q = h.s; return rd(q); } return 1.;'],
    [
      'const g = h; g.r = undefined; let o = 0.; for (let q = h.r, i = 0; i < 2; i++) { o += rd(q); } return o;',
    ],
    [
      'const g = h; for (let i = 0; i < 2; i++) { const q = h.r; if (i > 0) { return rd(q); } g.r = undefined; } return 1.;',
    ],
  ])('keeps its absent state: %s', (body) => {
    runsAsTypeScript(`${start}${body} }\n`);
  });

  it.each([
    ['const o = rd(h.s); const q = h.r; return o + rd(q);'],
    ['const o = rd(h.s); const q = h.r; return o + q(1.);'],
    ['const o = rd(h.s); const q = h.r; return o + rd(q ?? twice);'],
  ])('gives no warning where the program tests or calls the name: %s', (body) => {
    runsAsTypeScript(`${start}${body} }\n`);
  });

  it('warns where a name that is assigned later is called after the value may be gone', () => {
    const source = `${start}cleared(h); h.r = twice; const o = rd(h.s); let q = h.r; const v = q(1.); q = plus(1.); return o + v + q(1.); }\n`;
    const { diagnostics } = compile(source);
    expect(diagnostics.map((d) => d.code)).toEqual(['TS8083']);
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

describe('each question whether a type is an object', () => {
  const VF: Held = VALUES.find((v) => v.type === 'vec2 | f32')!;
  const HOLDS = `${declared(BF)}class O { o: T | undefined = undefined; }
interface I { m(): f32; }
interface J { m(): T; }
function clear(o: O): f32 { o.o = 5.; return 2.; }
`;

  it.each([
    [
      'the head of two loops with var',
      '',
      'let o = 0.; for (var q = h.r; o < 2.; ) { o += 1. + rd(q); } for (var q = h.r; o < 90.; ) { o += 50. + rd(q); } return o;',
    ],
    [
      'a method that reads a field into a name',
      'function mk(x: f32): I { const z = new H(); z.r = x; return { m(): f32 { const k = z.r; return rd(k); } }; }',
      'return mk(x).m();',
    ],
    [
      'a method that returns a field',
      'function mk(x: f32): J { const z = new H(); z.r = x; return { m(): T { return z.r; } }; }',
      'return rd(mk(x).m());',
    ],
    [
      'a method that reads a variable that a closure writes',
      '',
      'let q = h.r; const go = (): void => { q = 5.; }; const o = { m(): f32 { return rd(q); } }; go(); return o.m() + 9. * rd(h.r);',
    ],
    [
      'a method that reads a parameter that a closure writes',
      'function mk(q: T): f32 { const go = (): void => { q = 5.; }; const o = { m(): f32 { return rd(q); } }; go(); return o.m() + rd(q); }',
      'return mk(h.r) + 9. * rd(h.r);',
    ],
    [
      'a method that reads a struct built from a parameter',
      'function mk(q: T): I { const z: P = { r: q, n: 1. }; z.r = q; return { m(): f32 { return rd(q) + z.n + rd(z.r); } }; }',
      'const o = mk(h.r); h.r = 5.; return o.m() + 9. * rd(h.r);',
    ],
  ])('takes a union of values as a value: %s', (_, before, body) => {
    runsAsTypeScript(
      `${HOLDS}${before}\nexport function f(x: f32): f32 { const h = new H(); h.r = x; ${body} }\n`,
    );
  });

  it.each([
    ['const a: P = { r: h.o ?? 1., n: clear(h) }; return rd(a.r) + a.n;'],
    ['return two(same(h.o ?? 1.), clear(h));'],
  ])('keeps one read of a left side that is there: %s', (body) => {
    const source = `${HOLDS}function two(a: T, b: f32): f32 { return rd(a) + b; }
export function f(x: f32): f32 { const h = new O(); h.o = x; ${body} }\n`;
    runsAsTypeScript(source);
    expect(bothTake(source).result.wgsl).not.toContain('_sel0');
  });

  const COMPONENT = "if (typeof q !== 'number') { q.x = 9.; }";

  it.each([
    [
      'a field that a parameter destructures',
      `function m({ r: q }: H): f32 { ${COMPONENT} return rd(q); }`,
      'return m(h) + 1000. * rd(h.r);',
    ],
    ['a destructured let', '', `let { r: q } = h; ${COMPONENT} return rd(q) + 1000. * rd(h.r);`],
    ['a let', '', `let q = h.r; ${COMPONENT} return rd(q) + 1000. * rd(h.r);`],
  ])('writes a component of its own copy, as a vec2 does: %s', (_, before, body) => {
    const { module } =
      bothTake(`${declared(VF)}${before}\nexport function f(x: f32): f32 { const h = new H(); h.r = vec2(x, 2.); ${body} }
`).result;
    for (const x of RUNS)
      for (const { value } of engineRuns(module!, 'f', [x]))
        expect(value).toBeCloseTo(9 + 6 + 90 + 1000 * (x + 6 + 90), 1);
  });

  it('refuses a component write through a parameter as it does for a vec2', () => {
    const source = `${declared(VF)}function m(q: T): f32 { ${COMPONENT} return rd(q); }
export function f(x: f32): f32 { const h = new H(); return m(h.r) + x; }\n`;
    bothRefuse(
      source,
      'TS8018',
      'Cannot write through parameter "q" — parameters are not writable. Use a local or storage. ' +
        "To change the caller's value, return it, and write [a, b] = f(a, b) for more than one.",
    );
  });

  it('tells how to move a default after a destructured parameter into the body', () => {
    const at = (parameter: string, start: string): string => `${declared(BF)}
function first(): T { return 1.; }
function m({ n }: P, ${parameter}): f32 { ${start}return n + rd(b); }
export function f(x: f32): f32 { const p: P = { r: x, n: 2. }; return m(p); }\n`;
    const { diagnostics } = compile(at('b: T = first()', ''));
    expect(diagnostics.map((d) => d.code)).toEqual(['TS8020']);
    expect(diagnostics[0]!.message).toEndWith(
      'Write "b?: T", and start the body with "let bValue = b ?? first();".',
    );
    runsAsTypeScript(
      at('b?: T', 'let bValue = b ?? first(); ').replace('n + rd(b)', 'n + rd(bValue)'),
    );
  });
});

describe('the emitted text', () => {
  it('gives no flag to a function variable that is never absent, also in a loop', () => {
    const source = `"use typeshade";
type F = (a: f32) => f32;
function plus(b: f32): F { return (a: f32): f32 => a + b; }
function twice(a: f32): f32 { return a * 2.; }
export function f(x: f32): f32 { let p: F = plus(x); let q: F = plus(2.); let r = 0.;
  for (let i = 0; i < 3; i++) { r += p(x); p = q; q = twice; } return r; }\n`;
    runsAsTypeScript(source);
    const { result, editorWarnings } = bothTake(source);
    expect(result.wgsl).not.toContain('present');
    expect(editorWarnings).toEqual([]);
  });

  it('reads the place where nothing writes it while the name lives', () => {
    const body = 'const h = new H(); h.r = x; const q = h.r; return rd(q);';
    const { wgsl } = bothTake(`${declared(BF)}export function f(x: f32): f32 { ${body} }\n`).result;
    expect(wgsl).toContain('return rd_function(&h.r);');
  });
});
