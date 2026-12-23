// Verifies: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';

import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript, fragmentProgram } from '../../../testing/typescript-value.js';

const TYPES = `interface P { k: f32 }
interface Q { k: f32, i: P }
interface K { m(): f32 }
`;
const C = `class C { k: f32 = 3.; s(): void { this.k += 4.; } t(): void { this.s(); } }
function hc(c: C): void { c.t(); }
`;
const helpers = (kind: 'direct' | 'handed on'): string =>
  `function set(p: P): void { p.k += 4.; }
function hand(p: P): void { ${kind === 'direct' ? 'p.k += 4.;' : 'set(p);'} }
`;
const SAME = 'function same(p: P): P { return p; }\n';
const BY = 'function by(p: P, x: f32): f32 { p.k += x; return p.k; }\n';
const O = 'const p: P = { k: 3. };';
const ELEMENTS = 'const p: array<P, 2> = [{ k: 1. }, { k: 2. }];';
const NESTED = 'const p: Q = { k: 1., i: { k: 2. } };';

const writes: readonly (readonly [string, string, string, string, string?])[] = [
  ['a call', O, 'p.k', 'hand(p);'],
  ['a call on a let', 'let p: P = { k: 3. };', 'p.k', 'hand(p);'],
  ['a second name', O, 'p.k', 'const s = p; s.k = 9.;'],
  ['a second name of before', `${O} const s = p;`, 'p.k', 'hand(s);'],
  ['a call that gives the object back', O, 'p.k', 'hand(same(p));', SAME],
  ['a call in an expression', O, 'p.k', 'const z = by(p, 2.) + 1.;', BY],
  ['a method', 'const p = new C();', 'p.k', 'p.s();', C],
  ['a method that hands this on', 'const p = new C();', 'p.k', 'hc(p);', C],
  ['a call on an element', ELEMENTS, 'p[1].k', 'hand(p[1]);'],
  ['forEach', ELEMENTS, 'p[1].k', 'p.forEach(hand);'],
  ['a for/of loop', ELEMENTS, 'p[1].k', 'for (const e of p) { hand(e); }'],
  ['fill', 'const p: array<f32, 2> = [1., 2.];', 'p[1]', 'p.fill(7.);'],
  ['a call on a field', NESTED, 'p.i.k', 'hand(p.i);'],
  ['a second name of a field', `${NESTED} const s = p.i;`, 'p.i.k', 'hand(s);'],
  ['a local function', `${O} const lf = (): void => { hand(p); };`, 'p.k', 'lf();'],
  ['a loop', O, 'p.k', 'for (let i: i32 = 0; i < 2; i++) { hand(p); }'],
];

const HOLDERS = [
  ['a method', (read: string) => `const o = { m(): f32 { return ${read}; } };`, 'o.m()'],
  [
    'a getter',
    (read: string) => `const o = { get g(): f32 { return ${read}; }, z(): f32 { return 0.; } };`,
    'o.g',
  ],
] as const;

describe('an object literal reads a local object that is written while the literal lives', () => {
  for (const kind of ['direct', 'handed on'] as const)
    for (const [holder, literal, use] of HOLDERS)
      for (const [name, pre, read, write, more = ''] of writes)
        it(`${holder}, written by ${name}, ${kind}`, () => {
          agreesWithTypeScript(
            `${pre} ${literal(read)} ${write} return ${use} * 10. + ${read};`,
            TYPES + helpers(kind) + more,
          );
        });

  it('in a loop around the literal, and in a loop after it', () => {
    const before = TYPES + helpers('handed on');
    agreesWithTypeScript(
      'let t = 0.; for (let i: i32 = 0; i < 4; i++) { const p: P = { k: t }; const o = { m(): f32 { return p.k; } }; hand(p); t += o.m(); } return t;',
      before,
    );
    agreesWithTypeScript(
      `${O} const o = { m(): f32 { return p.k; } }; let t = 0.; while (t < 20.) { t += o.m(); hand(p); } return t;`,
      before,
    );
  });

  it('beside a method that writes it, and handed to a function', () => {
    const before = TYPES + helpers('handed on');
    agreesWithTypeScript(
      `${O} const o = { m(): f32 { return p.k; }, w(): void { hand(p); } }; o.w(); o.w(); return o.m() * 10. + p.k;`,
      before,
    );
    agreesWithTypeScript(
      'let p: P = { k: 3. }; const o = { w(): void { hand(p); } }; o.w(); return p.k;',
      before,
    );
    agreesWithTypeScript(
      `${O} const o: K = { m(): f32 { return p.k; } }; hand(p); return tk(o);`,
      `${before}function tk(o: K): f32 { return o.m(); }\n`,
    );
  });
});

describe('the literal keeps a copy where nothing writes the object while it lives', () => {
  const inLoop = (body: string): string =>
    `let t = 0.; while (t < 20.) { const p: P = { k: t }; ${body} } return t;`;
  const M = 'const o = { m(): f32 { return p.k; } };';
  const copies: readonly (readonly [string, string])[] = [
    ['a write before the literal', `hand(p); ${M} t += o.m() + 1.;`],
    ['a write of another object', `const q: P = { k: 1. }; ${M} hand(q); t += o.m() + q.k;`],
    [
      'a local function that writes and is called before the literal',
      `const lf = (): void => { hand(p); }; lf(); ${M} t += o.m() + 1.;`,
    ],
  ];
  for (const [name, body] of copies)
    it(`${name}, in a loop with no count`, () => {
      const { result } = agreesWithTypeScript(inLoop(body), TYPES + helpers('handed on'));
      expect(result.wgsl).not.toContain('cells_');
    });

  it('and is refused where a loop with no count would need a new cell on each trip', () => {
    bothRefuse(
      fragmentProgram(inLoop(`${M} hand(p); t += o.m() + 1.;`), TYPES + helpers('handed on')),
      'TS8099',
      'A method of an object literal holds a variable in a cell, and a loop (or a function that a loop calls) creates cells without a count the compiler knows: that is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Create the object literal outside the loop, or pass the variable as an argument.',
    );
  });
});

describe('a method of an object literal hands the object parameter around it on (issue #2902)', () => {
  const W = `function w(p: P): f32 { const o = { m(): f32 { hand(p); return p.k; } }; return o.m(); }
`;
  const CALL = `${O} const r = w(p); return r * 100. + p.k;`;
  const forms: readonly (readonly [string, string, string])[] = [
    ['from a method', W, CALL],
    [
      'from a getter',
      'function w(p: P): f32 { const o = { get g(): f32 { hand(p); return p.k; }, z(): f32 { return 0.; } }; return o.g; }\n',
      CALL,
    ],
    [
      'from a local function of the method',
      'function w(p: P): f32 { const o = { m(): void { const h = (): void => { hand(p); }; h(); } }; o.m(); return p.k; }\n',
      CALL,
    ],
    ['in its turn', W, `${O} return p.k + w(p) * 10. + p.k * 100.;`],
    [
      'on a new object in a counted loop',
      W,
      'let s = 0.; for (let i: i32 = 0; i < 3; i++) { s += w({ k: f32(i) }); } return s;',
    ],
    [
      'beside a write of the function that holds it',
      'function w(p: P): f32 { const o = { m(): f32 { return p.k; } }; hand(p); return o.m(); }\n',
      CALL,
    ],
    [
      'from a literal that is returned',
      'function mk(p: P): K { return { m(): f32 { hand(p); return p.k; } }; }\n',
      `${O} const o = mk(p); hand(p); const r = o.m(); return r * 100. + p.k;`,
    ],
  ];
  for (const kind of ['direct', 'handed on'] as const)
    for (const [name, more, body] of forms)
      it(`${name}, ${kind}`, () => {
        agreesWithTypeScript(body, TYPES + helpers(kind) + more);
      });
});
