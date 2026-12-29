// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { keysOf, keyTypeT } from '../key-types.js';
import { asType } from './widen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return a * 2.; }
function ap(f: Op, a: f32, b: f32) { return f(a, b); }
`;

function agrees(body: string, expected: number[], before = '') {
  const { result } = bothTake(`${head}${before}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a held function of fewer parameters where the type passes more (change 0162)', () => {
  it('is held, handed over and chosen', () => {
    const result = agrees(
      'const f: F = sq; const g: Op = f; return vec4(g(3., 4.), ap(f, 3., 4.), 0., 1.);',
      [9, 9, 0, 1],
    );
    expect(result.wgsl).toContain('c0: _fn_f32_f32_');
    agrees(
      'const f: F = sq; const k = 2.; const g: Op = k > 1. ? f : sq; const h: Op = k > 5. ? f : tw; return vec4(g(3., 4.), h(3., 4.), 0., 1.);',
      [9, 6, 0, 1],
    );
  });
  it('is stored in a field and returned', () => {
    agrees(
      'const f: F = sq; const h: H = { g: f }; return vec4(h.g(4., 1.), mk(f)(5., 1.), 0., 1.);',
      [16, 25, 0, 1],
      'interface H { g: Op }\nfunction mk(f: F): Op { return f; }\n',
    );
  });
  it('is written into an element, and stays refused inside an array literal', () => {
    agrees(
      'const f: F = sq; const a: array<Op, 2> = [sq, tw]; a[1] = f; return vec4(a[1](3., 1.), 0., 0., 1.);',
      [9, 0, 0, 1],
    );
    const halves = bothHalves(
      `${head}@fragment export function fs(): vec4 { const f: F = sq; const a: array<Op, 2> = [f, f]; return vec4(a[1](3., 1.)); }`,
    );
    expect(halves.compiler.length).toBeGreaterThan(0);
    expect(halves.editor.length).toBeGreaterThan(0);
  });
  it('reads a variable at the call, and runs a dropped argument once', () => {
    agrees(
      'let k = 1.; const f: F = (a) => a + k; const g: Op = f; k = 50.; return vec4(g(3., 4.), 0., 0., 1.);',
      [53, 0, 0, 1],
    );
    agrees(
      'let k = 2.; const bump = (): f32 => { k += 1.; return k; }; const f: F = sq; const g: Op = f; const r = g(k, bump()); return vec4(r, k, 0., 1.);',
      [4, 3, 0, 1],
    );
  });
  it('takes no parameter at all, and returns nothing', () => {
    agrees(
      'const z: () => f32 = () => 7.; const g: Op = z; return vec4(g(3., 4.), 0., 0., 1.);',
      [7, 0, 0, 1],
    );
    agrees(
      'let n = 0.; const f: (a: f32) => void = (a) => { n += a; }; const g: (a: f32, b: f32) => void = f; g(3., 9.); g(4., 9.); return vec4(n, 0., 0., 1.);',
      [7, 0, 0, 1],
    );
  });
});

it('a member that keeps its index in a wider set has the type of that set', () => {
  const [narrow, wide] = [keyTypeT(['a', 'b']), keyTypeT(['a', 'b', 'c'])];
  const value = asType({ op: 'lit', type: narrow, value: 1 }, wide, {} as never);
  expect(value).toMatchObject({ op: 'lit', value: 1 });
  expect(keysOf(value?.type)).toEqual(['a', 'b', 'c']);
});

const WRITES = `"use typeshade";
interface P { k: f32; }
type Op = (p: P, i: f32) => f32;
function nine(p: P): f32 { p.k = 9.; return p.k; }
function four(p: P): f32 { p.k = 4.; return p.k; }
function read(p: P): f32 { return p.k; }
function seven(p: P): f32 { p.k = 7.; return 1.; }
function ap(p: P, g: Op): f32 { return g(p, 1.); }
function root(p: P, g: Op): f32 { return g(p, Math.sqrt(4.)); }
function late(p: P, g: Op): f32 { return g(p, seven(p)); }
`;

const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'return']);
const TEXT_BUILTINS = new Set([
  'vec2',
  'vec3',
  'vec4',
  'location',
  'layout',
  'float',
  'uint',
  'select',
  'mix',
  'max',
  'sqrt',
]);

function undeclaredCalls(text: string): string[] {
  const declared = new Set(
    [...text.matchAll(/^\s*(?!return\b)\w+\s+(\w+)\s*[({]/gm)].map((m) => m[1]!),
  );
  const called = [...text.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]!);
  return [...new Set(called)].filter(
    (name) => !declared.has(name) && !KEYWORDS.has(name) && !TEXT_BUILTINS.has(name),
  );
}

function givesFrom(source: string, value: number): void {
  const { result } = bothTake(
    `${source}
@fragment export function fs(): vec4 { return vec4(f(), 0., 0., 1.); }`,
  );
  for (const run of [compileModule, compileModuleJs]) {
    expect(run(result.module).fns.f!(), run.name).toBe(value);
  }
  expect(undeclaredCalls(result.wgsl!)).toEqual([]);
  expect(undeclaredCalls(result.glsl!.fragment!)).toEqual([]);
}

const withP = (head: string, body: string): string =>
  `${head}function f(): f32 { const p: P = { k: 1. }; ${body} }`;

const gives = (body: string, value: number): void => givesFrom(withP(WRITES, body), value);

function refusesWith(body: string, text: string): void {
  const halves = bothHalves(withP(WRITES, body).replace('function f()', 'export function f()'));
  expect(halves.compiler).toEqual([`typeshade ${text}`]);
  expect(halves.editor).toEqual(halves.compiler);
}

describe('a held function that takes fewer parameters and writes the object it is given (#3146)', () => {
  it('finds a call of a function that a text does not declare', () => {
    expect(undeclaredCalls('fn a() -> f32 {\n  return b(1.0);\n}')).toEqual(['b']);
  });

  it('is handed over by a second name', () => {
    gives('const h = nine; return ap(p, h) + p.k * 10.;', 99);
  });

  it('is held under the wider type', () => {
    gives('const h = nine; const g: Op = h; return g(p, 1.) + p.k * 10.;', 99);
  });

  it('is one of two that a variable holds', () => {
    gives('let h = nine; if (p.k > 0.) { h = four; } return ap(p, h) + p.k * 10.;', 44);
  });

  it('is held beside one that only reads', () => {
    gives('let h = read; if (p.k > 5.) { h = nine; } return ap(p, h) + p.k * 10.;', 11);
  });

  it('is learned through a chain of names', () => {
    gives('const a = nine; const b = a; const c = b; return ap(p, c) + p.k * 10.;', 99);
  });

  it.each([
    'const h = nine; const g: Op = h; const r = g(p, seven(p)); return r + p.k * 10.;',
    'const h = nine; const r = late(p, h); return r + p.k * 10.;',
    'let h = read; if (p.k > 0.) { h = nine; } const g: Op = h; const r = g(p, seven(p)); return r + p.k * 10.;',
  ])('writes the caller object after an argument that it does not take: %s', (body) => {
    gives(body, 99);
  });

  it.each([
    ['nine', 'g(p)', 'TS8019: "g" expects 2 argument(s), got 1.'],
    ['nine', 'g(p, 1., 2.)', 'TS8019: "g" expects 2 argument(s), got 3.'],
    ['nine', 'g(p, true)', 'TS8003: Argument 2 of "g" type mismatch.'],
    ['nine', 'g(p, nine)', 'TS8003: Argument 2 of "g" type mismatch.'],
    ['read', 'g(p)', 'TS8019: "g" expects 2 argument(s), got 1.'],
    ['read', 'g(p, 1., 2.)', 'TS8019: "g" expects 2 argument(s), got 3.'],
    ['read', 'g(p, true)', 'TS8003: Argument 2 of "g" type mismatch.'],
  ])('holds %s and refuses %s by the name that the author calls', (held, call, text) => {
    refusesWith(`const h = ${held}; const g: Op = h; return ${call};`, text);
  });

  it.each([
    ['g(p);', 'TS8019: "g" expects 2 argument(s), got 1.'],
    ['g(p, 1., 2.);', 'TS8019: "g" expects 2 argument(s), got 3.'],
    ['g(p, true);', 'TS8003: Argument 2 of "g" type mismatch.'],
  ])('refuses the statement %s', (call, text) => {
    refusesWith(`const h = nine; const g: Op = h; ${call} return p.k;`, text);
  });

  it.each([
    'g(p, Math.sqrt(4.))',
    'g(p, Math.max(p.k, 4.))',
    'g(p, f32(4))',
    'late(p, h)',
    'root(p, h)',
  ])('writes the caller object, whatever expression it does not take: %s', (call) => {
    gives(`const h = nine; const g: Op = h; const r = ${call}; return r + p.k * 10.;`, 99);
  });

  it('writes the element that the call names before a dropped argument moves the index', () => {
    const head = `${WRITES}let at = 0;
function step(): f32 { at += 1; return 1.; }
`;
    const body =
      'const a: array<P, 2> = [{ k: 1. }, { k: 2. }]; const h = nine; const g: Op = h; const r = g(a[at], step()); return r + a[0].k * 10. + a[1].k * 100.;';
    givesFrom(withP(head, body), 299);
  });

  it('refuses an object that no place names, also where a dropped argument runs', () => {
    const choice = bothHalves(
      withP(
        WRITES,
        'const z: P = { k: 5. }; const h = nine; const g: Op = h; return g(p.k > 0. ? p : z, seven(p));',
      ),
    );
    expect(choice.compiler.join()).toContain('TS8073');
    const method = bothHalves(
      withP(
        `${WRITES}class A { go(p: P): f32 { const h = nine; const g: Op = h; return g(p, Math.sqrt(4.)); } }
`,
        'const a = new A(); return a.go(p);',
      ),
    );
    expect(method.compiler.join()).toContain('TS8073');
  });

  describe.each([
    ['optional', '(p: P, i?: f32) => f32'],
    ['rest', '(p: P, ...x: f32[]) => f32'],
  ])('under a type with an %s parameter', (_, type) => {
    const head = `${WRITES}interface H { p: P; }
type Longer = ${type};
let at = 0;
function step(): f32 { at += 1; return 1.; }
function adds(p: P): f32 { p.k = p.k + 10.; return p.k; }
function replaces(h: H): f32 { h.p = { k: 5. }; return 3.; }
function handed(g: Longer, h: H): f32 { return g(h.p, replaces(h)); }
`;
    it.each([
      [
        'a field that the dropped argument replaces',
        'const h: H = { p: { k: 1. } }; const g: Longer = adds; const r = g(h.p, replaces(h)); return r * 100. + h.p.k;',
        1105,
      ],
      [
        'such a field through a parameter',
        'const h: H = { p: { k: 1. } }; const r = handed(adds, h); return r * 100. + h.p.k;',
        1105,
      ],
      [
        'an element whose index the dropped argument moves',
        'const q: array<P, 2> = [{ k: 1. }, { k: 2. }]; const g: Longer = adds; const r = g(q[at], step()); return r * 10000. + q[0].k * 100. + q[1].k;',
        111102,
      ],
      [
        'a const beside a pure argument',
        'const g: Longer = adds; const r = g(p, Math.sqrt(4.)); return r * 100. + p.k;',
        1111,
      ],
    ])('writes %s', (_form, body, value) => {
      givesFrom(withP(head, body), value);
    });
  });

  it('keeps two types of string keys apart when it drops a value of each', () => {
    const head = `${WRITES}type K1 = (p: P, m?: "x" | "y") => f32;
type K2 = (p: P, m?: "a" | "b") => f32;
type L1 = (p: P, m: array<"x" | "y", 1>) => f32;
type L2 = (p: P, m: array<"a" | "b", 1>) => f32;
function k1(x: f32): "x" | "y" { return x > 0. ? "y" : "x"; }
function k2(x: f32): "a" | "b" { return x > 0. ? "b" : "a"; }
`;
    givesFrom(
      withP(
        head,
        'const z: P = { k: 5. }; const a: K1 = nine; const b: K2 = nine; return a(p, k1(1.)) + b(z, k2(2.));',
      ),
      18,
    );
    givesFrom(
      withP(
        head,
        'const z: P = { k: 5. }; const h = nine; const a: L1 = h; const b: L2 = h; return a(p, [k1(1.)]) + b(z, [k2(2.)]) + p.k + z.k;',
      ),
      36,
    );
  });

  it('fills the default of a parameter that it takes for an absent argument', () => {
    const head = `${WRITES}type Three = (p: P, a?: f32, b?: f32) => f32;
function adds(p: P, a: f32 = 2.): f32 { p.k = p.k + a; return p.k; }
`;
    givesFrom(
      withP(head, 'const g: Three = adds; const r = g(p, undefined, seven(p)); return r + p.k;'),
      18,
    );
    givesFrom(
      withP(
        head,
        'const m: f32 | undefined = p.k > 9. ? 1. : undefined; const g: Three = adds; const r = g(p, m, seven(p)); return r + p.k;',
      ),
      18,
    );
  });

  it('runs a dropped argument of a function with no result, and drops a function', () => {
    const head = `${WRITES}type Quiet = (p: P, i: f32) => void;
type WithRun = (p: P, run: () => void) => f32;
function quiet(p: P) { p.k = p.k + 2.; }
`;
    givesFrom(withP(head, 'const h = quiet; const g: Quiet = h; g(p, seven(p)); return p.k;'), 9);
    givesFrom(
      withP(
        head,
        'let y = 0.; const h = nine; const g: WithRun = h; const r = g(p, () => { y += 1.; }); return r + p.k + y;',
      ),
      18,
    );
  });

  it('says why a default that reads a local cannot be filled', () => {
    const { compiler } = bothHalves(
      withP(
        WRITES,
        'let z = 1.; function adds(x: f32, y: f32 = z): f32 { return x + y; } const h = adds; return h(1.);',
      ),
    );
    expect(compiler.join()).toContain('TS8099');
    expect(compiler.join()).not.toContain('expects 2 argument(s)');
  });

  it('refuses an argument that it does not take by the error inside the argument', () => {
    refusesWith(
      'const h = nine; const g: Op = h; return g(p, missing);',
      'TS8022: Unknown identifier "missing".',
    );
    const typed = (arrow: string): readonly string[] =>
      bothHalves(
        withP(
          `${WRITES}type With = (p: P, x: (a: f32) => f32) => f32;\nexport `,
          `const h = nine; const g: With = h; return g(p, ${arrow});`,
        ),
      ).compiler;
    expect(typed('(a) => a + 1.')).toEqual([]);
    expect(typed('(a) => { let q: i32 = 1.5; return a; }').join()).toContain('TS8003');
    expect(typed('(a) => true').join()).toContain('TS80');
  });

  it('passes each argument that fits the type, though it does not take it', () => {
    const types = `class A { v: f32 = 1.; }
class B extends A { w: f32 = 2.; }
type OfNumber = (p: P, i: f32, n: i32) => f32;
type OfBase = (p: P, a: A) => f32;
`;
    givesFrom(
      withP(WRITES + types, 'const h = nine; const g: OfNumber = h; return g(p, 1, 2) + p.k;'),
      18,
    );
    givesFrom(
      withP(WRITES + types, 'const h = nine; const g: OfBase = h; return g(p, new B()) + p.k;'),
      18,
    );
  });
});

const WIDER = `"use typeshade";
interface P { k: f32; }
type T2 = (p: P, i: f32) => f32;
type T3 = (p: P, i: f32, j: f32) => f32;
type T4 = (p: P, i: f32, j: f32, l: f32) => f32;
type T5 = (p: P, i: f32, j: f32, l: f32, m: f32) => f32;
function w1(p: P): f32 { p.k = p.k + 2.; return p.k * 3.; }
function w2(p: P, i: f32): f32 { p.k = p.k + 2.; return p.k * 3.; }
function r1(p: P): f32 { return p.k * 2.; }
function r2(p: P, i: f32): f32 { return p.k * 4.; }
function ap3(p: P, g: T3): f32 { return g(p, 2., 2.); }
`;

describe('several wrapped functions whose names a later pass gives again (#3146)', () => {
  it('drops the wrapper of one type where another type has a wrapper of its name', () => {
    const functions = `function one(p: P): f32 { const b = w1; const c: T3 = b; return c(p, 1., 1.); }
function two(p: P): f32 { const a = r2; const d: T4 = a; return d(p, 1., 1., 1.); }
`;
    givesFrom(withP(WIDER + functions, 'const r = one(p); return r + two(p);'), 21);
  });

  it('settles where one type is held under a wider one', () => {
    const body =
      'const a = r2; const b = w1; const c: T3 = b; const d: T4 = a; const e: T4 = c; return d(p, 1., 1., 1.) + e(p, 1., 1., 1.);';
    givesFrom(withP(WIDER, body), 13);
  });

  it('drops a wrapper that an earlier pass dropped and made again', () => {
    const body =
      'const a = r1; const b = w2; const c = r2; const d: T3 = c; const e: T5 = d; const r = ap3(p, b); const h: T2 = a; return r * 3. + h(p, 1.) + e(p, 1., 1., 1., 1.) + p.k * 100.;';
    givesFrom(withP(WIDER, body), 345);
  });
});

describe('a held function with a default, called without it', () => {
  const head = `"use typeshade";
function d(x: f32, y: f32 = 2.): f32 { return x + y; }
function e(x: f32, y: f32 = 3.): f32 { return x * y; }
function o(x: f32, y?: f32): f32 { return y === undefined ? x : x + y; }
function pick(b: boolean) { return b ? d : e; }
`;
  it.each([
    ['const h = d; return h(1.);', 3],
    ['const h = o; return h(1.);', 1],
    ['let h = d; if (h(1.) > 2.) { h = e; } return h(4.);', 12],
    ['return pick(true)(3.);', 5],
  ])('fills the default: %s', (body, value) => {
    givesFrom(`${head}function f(): f32 { ${body} }`, value);
  });
});

describe('a held function that reads an object which a dropped argument writes (#3484)', () => {
  const head = `${WRITES}type A2 = array<f32, 2>;
interface H { p: P; }
let last = 0.;
function reads(p: P): f32 { return p.k; }
function both(p: P, q: P): f32 { return p.k * 10. + q.k; }
function notes(p: P) { last = p.k; }
function same(p: P): P { return p; }
function first(a: A2): f32 { return a[0]; }
function fills(a: A2): f32 { a[0] = 7.; return 1.; }
function replaces(h: H): f32 { h.p = { k: 5. }; return 3.; }
`;
  describe.each([
    ['optional', 'i?: f32'],
    ['rest', '...x: f32[]'],
  ])('under a type with an %s parameter', (_, more) => {
    const type = (taken: string, result = 'f32'): string => `(${taken}, ${more}) => ${result}`;
    it.each([
      ['a result', `const g: ${type('p: P')} = reads; return g(p, seven(p));`, 7],
      [
        'a test',
        `const g: ${type('p: P')} = reads; if (g(p, seven(p)) > 6.) { return 1.; } return 0.;`,
        1,
      ],
      ['a statement', `const g: ${type('p: P', 'void')} = notes; g(p, seven(p)); return last;`, 7],
      [
        'a returned object',
        `const g: ${type('p: P', 'P')} = same; const r = g(p, seven(p)); return r.k;`,
        7,
      ],
      [
        'an array',
        `const a: A2 = [1., 2.]; const g: ${type('a: A2')} = first; return g(a, fills(a));`,
        7,
      ],
      [
        'a chosen object',
        `const z: P = { k: 5. }; const g: ${type('p: P')} = reads; return g(p.k > 0. ? p : z, seven(p));`,
        7,
      ],
      ['a parameter', 'return through(reads, p);', 7],
      [
        'an operand before the call',
        `const g: ${type('p: P')} = reads; return p.k * 10. + g(p, seven(p));`,
        17,
      ],
      ['two objects', `const g: ${type('p: P, q: P')} = both; return g(p, p, seven(p));`, 77],
      [
        'a loop test with an operand before the call',
        `const g: ${type('p: P')} = reads; let n = 0.; while (n + g(p, seven(p)) < 9.) { n += 1.; } return n;`,
        2,
      ],
      [
        'a replaced field',
        `const h: H = { p: { k: 1. } }; const g: ${type('p: P')} = reads; return g(h.p, replaces(h)) * 10. + h.p.k;`,
        15,
      ],
    ])('gives the value of TypeScript for %s', (_form, body, value) => {
      const through = `function through(g: ${type('p: P')}, p: P): f32 { return g(p, seven(p)); }\n`;
      givesFrom(withP(head + through, body), value);
    });
  });

  it.each([
    [
      'a scalar',
      'let t = 1.; const g: Rest = (q) => q.k * 10. + t; const s = (): f32 => { t = 3.; return t; }; return g(p, s());',
      13,
    ],
    [
      'a vector',
      'let t = vec2(1., 2.); const g: Rest = (q) => q.k * 10. + t.x; const s = (): f32 => { t = vec2(3., 4.); return 1.; }; return g(p, s());',
      13,
    ],
    [
      'a scalar beside the object',
      'let t = 1.; const g: Rest = (q) => q.k * 10. + t; const s = (): f32 => { t = 3.; p.k = 2.; return t; }; return g(p, s());',
      23,
    ],
    [
      'a scalar in a loop test',
      'let t = 1.; const g: Rest = (q) => q.k * 10. + t; const s = (): f32 => { t += 1.; return t; }; let c = 0.; while (g(p, s()) < 15. && c < 20.) { c += 1.; } return c * 100. + t;',
      305,
    ],
  ])('reads what a dropped argument writes into a captured variable: %s', (_form, body, value) => {
    givesFrom(withP(`${head}type Rest = (p: P, ...x: f32[]) => f32;\n`, body), value);
  });
});
