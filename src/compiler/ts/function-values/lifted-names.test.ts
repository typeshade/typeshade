import { describe, it } from 'bun:test';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const DECLARED = `interface P { k: f32 }
type T0 = () => f32;
type T1 = (a: f32) => f32;
type TP = (p: P) => f32;
interface A { f: T0 }
interface B { f: T1 }
interface C { f: TP }
class K { k = 3.; via(f: T1): f32 { return f(this.k) + this.k; } }
function ua(x: A): f32 { return x.f(); }
function ub(x: B): f32 { return x.f(2.); }
function uc(x: C): f32 { const p: P = { k: 5. }; return x.f(p) + p.k; }
function one(): f32 { return 1.; }
function sq(a: f32): f32 { return a * a; }
function through(f: T1, x: f32): f32 { return f(x) + 1.; }
function same<T>(x: T, f: (a: T) => T): T { return f(x); }
`;

const FORMS: readonly (readonly [string, string])[] = [
  [
    'an arrow function of a field',
    'const r = g(ub({ f: (a) => a + ua({ f: one }) })); return r + ua({ f: () => 8. });',
  ],
  [
    'an arrow function that takes an object',
    'const r = g(uc({ f: (p) => p.k + ua({ f: one }) })); return r + ua({ f: () => 8. });',
  ],
  [
    'a function that takes fewer parameters',
    'const r = g(ub({ f: one }) + ub({ f: (a) => a + ua({ f: one }) })); return r + ua({ f: () => 8. });',
  ],
  [
    'a function handed to a function',
    'const r = g(through((a) => a + ua({ f: one }), 2.)); return r + through((a) => ua({ f: () => a }), 4.);',
  ],
  [
    'a function handed to a method',
    'const k = new K(); const r = g(k.via((a) => a + ua({ f: one }))); return r + k.via((a) => ua({ f: () => a }));',
  ],
  [
    'a function handed to a generic function',
    'const r = g(same(2., (a) => a + ua({ f: one }))); return r + same(4., (a) => ua({ f: () => a }));',
  ],
  [
    'a function handed to a local function',
    'const own = (c: T0, x: f32): f32 => c() + x; const r = g(own(() => 2. + ua({ f: one }), 1.)); return r + own(() => ua({ f: () => 8. }), 3.);',
  ],
];

describe('a lifted function keeps its name from one pass to the next (#3535)', () => {
  for (const [label, body] of FORMS)
    it(`gives the value of TypeScript for ${label} in the argument of a held function`, () => {
      agreesWithTypeScript(`const g: T1 = sq; ${body}`, DECLARED);
    });

  const JOINED: readonly (readonly [string, string, string])[] = [
    [
      'a generic instance',
      'return start();',
      `function scale<T>(x: T, by: T0): f32 { return ua({ f: () => by() * 2. }); }
function run(two: T0): f32 { return ua({ f: two }); }
function two(): f32 { return 2.; }
function scale_f32(): f32 { const g: T1 = sq; return g(scale(1., two)) + run(() => 3.); }
function start(): f32 { return scale_f32(); }`,
    ],
    [
      'an instance of another generic function',
      'const g: T2 = add; const r = g(pick(1., 2.), 1.); return r + ub({ f: pick_f32 });',
      `type T2 = (a: f32, b: f32) => f32;
function add(a: f32, b: f32): f32 { return a + b; }
function pick<A, Q>(a: A, b: Q): f32 { return ub({ f: (z) => z + 1. }); }
function pick_f32<Q>(b: Q): f32 { return 5.; }`,
    ],
    [
      'a local function of an instance',
      'return start();',
      `function wrap<T>(x: T): f32 { const h_v = (a: f32): f32 => a * ua({ f: () => 2. }); return h_v(3.); }
function run(v: T0): f32 { return ua({ f: v }); }
function wrap_f32_h(): f32 { const g: T1 = sq; return g(wrap(1.)) + run(() => 3.); }
function start(): f32 { return wrap_f32_h(); }`,
    ],
  ];
  for (const [label, body, top] of JOINED)
    it(`gives the value of TypeScript when ${label} joins to the same name`, () => {
      agreesWithTypeScript(body, `${DECLARED}${top}\n`);
    });
});
