// Verifies: Rule 7.9, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript, fragmentProgram } from '../../../testing/typescript-value.js';

const DECLARED = `class V { v: f32 = 1.; add(z: f32): f32 { this.v += z; return this.v; } }
class W { o: V = new V(); }
function go(o: V, z: f32): f32 { o.v += z; return o.v; }
function less(o: V, z: f32): f32 { o.v -= z; return o.v; }
function same(o: V, z: f32): V { o.v += z; return o; }
function store(xs: array<V, 2>, i: i32): f32 { xs[i] = new V(); return 2.; }
function first(xs: array<f32, 2>, z: f32): f32 { xs[0] += z; return xs[0]; }
`;

const KEPT_IN_A_CLOSURE =
  'let o = new V(); const rs = (z: f32): f32 => { o = new V(); return z; }; const h = (): f32 => go(o, rs(3.)); const r = h(); return r + o.v * 10.;';

const AGREE: readonly (readonly [string, string])[] = [
  [
    'a variable',
    'let o = new V(); const rs = (z: f32): f32 => { o = new V(); return z; }; const r = go(o, rs(3.)); return r + o.v * 10.;',
  ],
  [
    'a receiver',
    'let o = new V(); const rs = (z: f32): f32 => { o = new V(); return z; }; const r = o.add(rs(3.)); return r + o.v * 10.;',
  ],
  [
    'an array',
    'let xs: array<f32, 2> = [1., 2.]; const rs = (z: f32): f32 => { xs = [5., 6.]; return z; }; const r = first(xs, rs(3.)); return r + xs[0] * 10.;',
  ],
  [
    'a field',
    'const w = new W(); const rs = (z: f32): f32 => { w.o = new V(); return z; }; const r = go(w.o, rs(3.)); return r + w.o.v * 10.;',
  ],
  [
    'a field of an object that is replaced',
    'let w = new W(); const rs = (z: f32): f32 => { w = new W(); return z; }; const r = go(w.o, rs(3.)); return r + w.o.v * 10.;',
  ],
  [
    'an element',
    'const ws: array<V, 2> = [new V(), new V()]; const rs = (z: f32): f32 => { ws[1] = new V(); return z; }; const r = go(ws[1], rs(3.)) + go(ws[0], rs(4.)); return r + ws[0].v * 10. + ws[1].v * 100.;',
  ],
  [
    'an object that is written after it comes',
    'let o = new V(); const rs = (z: f32): f32 => { o = new V(); o.v = 7.; return z; }; const r = go(o, rs(3.)); return r + o.v * 10.;',
  ],
  [
    'a held function',
    'let o = new V(); const h: (o: V, z: f32) => f32 = o.v > 2. ? go : less; const rs = (z: f32): f32 => { o = new V(); return z; }; const r = h(o, rs(3.)); return r + o.v * 10.;',
  ],
  [
    'a call that is moved ahead',
    'let o = new V(); const rs = (z: f32): f32 | undefined => { o = new V(); return undefined; }; const r = go(o, rs(3.) ?? 4.); return r + o.v * 10.;',
  ],
  ['a variable that a function captures', KEPT_IN_A_CLOSURE],
  [
    'each turn of a loop',
    'let o = new V(); let s = 0.; const rs = (z: f32): f32 => { o = new V(); return z; }; for (let i = 0; i < 3; i++) { s += go(o, rs(3.)); o.v = 5.; } return s + o.v * 10.;',
  ],
  [
    'a function that captures the variable, which reads the new object',
    'let o = new V(); const rs = (z: f32): f32 => { o = new V(); return z; }; const wr = (z: f32): f32 => { o.v += z; return o.v; }; const r = wr(rs(3.)); return r + o.v * 10.;',
  ],
];

const ELEMENTS: readonly (readonly [string, string])[] = [
  [
    'another element',
    'const ws: array<V, 2> = [new V(), new V()]; return go(ws[0], store(ws, 1)) + ws[0].v * 10.;',
  ],
  [
    'the element',
    'const ws: array<V, 2> = [new V(), new V()]; return go(ws[1], store(ws, 1)) + ws[1].v * 10.;',
  ],
];

const REFUSED: readonly (readonly [string, string, string])[] = [
  [
    'the function gives back',
    'same(o, rs(3.))',
    'let o = new V(); const rs = (z: f32): f32 => { o = new V(); return z; }; const r = same(o, rs(3.)).v; return r + o.v * 10.;',
  ],
  [
    'may be replaced',
    'go(o, rs(3.))',
    'let o = new V(); const rs = (z: f32): f32 => { if (z > 2.) { o = new V(); } return z; }; const r = go(o, rs(3.)); return r + o.v * 10.;',
  ],
  [
    'is replaced in an arm',
    'go(o, o.v > 0. ? rs(3.) : 4.)',
    'let o = new V(); const rs = (z: f32): f32 => { o = new V(); return z; }; const r = go(o, o.v > 0. ? rs(3.) : 4.); return r + o.v * 10.;',
  ],
  [
    'is written and then replaced',
    'go(o, rs(3.))',
    'let o = new V(); const rs = (z: f32): f32 => { o.v = 7.; o = new V(); return z; }; const r = go(o, rs(3.)); return r + o.v * 10.;',
  ],
  [
    'is replaced and written by a call in the argument',
    'go(o, go(o, rs(3.)))',
    'let o = new V(); const rs = (z: f32): f32 => { o = new V(); return z; }; const r = go(o, go(o, rs(3.))); return r + o.v * 10.;',
  ],
  [
    'stands at an index that only the run knows',
    'go(ws[i], rs(3.))',
    'const ws: array<V, 2> = [new V(), new V()]; const i = u32(ws[0].v); const rs = (z: f32): f32 => { ws[1] = new V(); return z; }; const r = go(ws[i], rs(3.)); return r + ws[1].v * 10.;',
  ],
];

const lost = (call: string): string =>
  `"${call}" passes an object, and a later argument may put another one in its place. The ` +
  'function writes into the object from before, which is not supported yet here. To write into ' +
  'the new object, take the later argument in a const on a line of its own first. To write into ' +
  'an object that nothing else reads, pass a copy that a let holds.';

describe('a function writes into the object that it is given (issue 3053)', () => {
  for (const [label, body] of AGREE)
    it(`and not into the one that a later argument puts in its place: ${label}`, () => {
      agreesWithTypeScript(body, DECLARED);
    });

  for (const [label, body] of ELEMENTS)
    it(`knows ${label} that a function replaces at an index it is given`, () => {
      agreesWithTypeScript(body, DECLARED);
    });

  it('takes a function that gives back a new object with the values of its parameter', () => {
    agreesWithTypeScript(
      'let o: P = { v: 1. }; const rs = (z: f32): f32 => { o = { v: 1. }; return z; }; return part(o, rs(3.)).v + o.v * 10.;',
      `interface P { v: f32 }
function part(o: P, z: f32): P { o.v += z; return { v: o.v }; }
`,
    );
  });

  it('refuses the object of a parameter, which the caller still holds', () => {
    bothRefuse(
      fragmentProgram(
        'const p = new V(); return change(p) + p.v * 10.;',
        `${DECLARED}function change(o: V): f32 { const rs = (z: f32): f32 => { o = new V(); return z; }; return go(o, rs(2.)); }
`,
      ),
      'TS8099',
      lost('go(o, rs(2.))'),
    );
  });

  for (const [label, call, body] of REFUSED)
    it(`refuses an object that ${label}`, () => {
      bothRefuse(fragmentProgram(body, DECLARED), 'TS8099', lost(call));
    });
});
