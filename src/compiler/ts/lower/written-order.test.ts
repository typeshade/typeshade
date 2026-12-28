import { describe, expect, it } from 'bun:test';
import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { f32T } from '../../../core/ir/types.js';
import { NO_LIBRARY_WARNING, bothTake } from '../../../testing/both-halves.js';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';
import { asOneUnit, movedInto, stripMoved } from '../sequence/moved.js';

// Verifies: Rule 7.9, Rule 8.25

const HELPERS = `let g: f32 = 0.;
class Cell { v: f32 = 0.; }
class Host {
  q: array<Cell, 2> = [new Cell(), new Cell()];
  v: f32 = 1.;
  me(): f32 { return this.v + more(this.q); }
}
interface Pair { v: f32; w: f32; }
function first(x: f32): f32 { return x; }
function bump(): f32 { g += 1.; return g; }
function add(c: Cell): void { c.v += 1.; }
function mk(x: f32): array<Cell, 2> {
  const r: array<Cell, 2> = [new Cell(), new Cell()];
  r[0].v = x;
  return r;
}
function more(p: array<Cell, 2>): f32 { p.forEach(add); return p[0].v; }
function touch(c: Cell): array<Cell, 2> { c.v += 1.; return [new Cell(), new Cell()]; }
function step(c: Cell): f32 { c.v += 1.; return c.v; }
function takePair(s: Pair): f32 { s.w += 1.; return s.v * 10. + s.w; }
`;
const CELLS = 'const d = new Cell(); const e = new Cell(); ';

const TAKES_ONE = 'const one: (x: f32, y?: f32) => f32 = first; ';

const PROGRAMS: Readonly<Record<string, string>> = {
  'an argument that the callee does not take, before a call on its right': `${TAKES_ONE}
    return one(1., bump()) + bump() * 10. + g * 100.;`,
  'an argument that the callee does not take, after an operand on its left': `${TAKES_ONE}
    return bump() + one(g, bump() * bump()) * 10. + g * 100.;`,
  'an argument that the callee does not take, in the first of two declarators': `${TAKES_ONE}
    const a = one(1., bump()), b = g;
    return a + b * 10.;`,
  'an argument that the callee does not take, on the right of a list pattern': `${TAKES_ONE}
    const [a, b] = [one(g, bump()), bump()];
    return a + b * 10. + g * 100.;`,
  'a value held for one operand stays behind the operand on its left': `${CELLS}
    return d.v * 100. + (step(d) * 10. + more(touch(e)));`,
  'two values held for one statement keep their order': `${CELLS}
    const a = step(d), y = d.v * a * 10. + more(touch(d));
    return y;`,
  'a value held inside the argument of a held value': `${CELLS}
    return d.v * 100. + more(mk(step(d) + more(touch(e))));`,
  'a local function writes a captured variable': `let k: f32 = 1.;
    const inc = (): f32 => { k += 1.; return k; };
    return k * 100. + more(mk(inc()));`,
  'a for header with several declarators': `${CELLS}
    let r: f32 = 0.;
    for (let i: u32 = 0, a: f32 = d.v, b: f32 = more(touch(d)) + d.v; i < 2; i++) { r += a * 10. + b; }
    return r;`,
  'the value of ??= on a local': `${CELLS}
    let o: f32 | undefined = undefined;
    o ??= d.v * 10. + more(touch(d));
    return o ?? 9.;`,
  'the call on the left writes module state that a held object reads':
    'return bump() * 100. + takePair({ v: g, w: 0. });',
  'an update of a for': `${CELLS}
    let r: f32 = 0.;
    for (let i: f32 = 0.; i < 9.; i += d.v + (step(d) + more(touch(e)))) { r += 1.; }
    return r * 10. + d.v;`,
  'a while test that writes on both sides': `const m = new Host();
    let r: f32 = 0.;
    while (r < 5. && m.me() + more(m.q) < 9.) { r += 1.; }
    return r * 100. + m.q[0].v;`,
  'a while test that writes in the bound, with a continue': `const q = mk(0.);
    let r: f32 = 0.;
    while (r * 2. < 8. - more(q)) { r += 1.; if (r > 1.) { continue; } r += 0.5; }
    return r * 100. + q[0].v;`,
  'a name of an element after a call that writes only a field': `const q = mk(1.);
    const c = q[0];
    more(q);
    return c.v * 10. + q[1].v;`,
  'a name of an element at an index that changes later': `const q = mk(1.);
    let i: u32 = 0;
    const c = q[i];
    i = 1;
    more(q);
    return c.v * 10. + q[i].v;`,
  'a loop over an array that a call in the body writes': `const q = mk(1.);
    let r: f32 = 0.;
    for (const c of q) { more(q); r = r * 10. + c.v; }
    return r;`,
};

const HELD = `${HELPERS}
class Box { f: () => f32; constructor(f: () => f32) { this.f = f; } go(): f32 { return this.f(); } }
function run(f: () => f32): f32 { return f(); }
function choose(b: bool, f: () => f32, h: () => f32): () => f32 { return b ? f : h; }
`;

const HELD_FUNCTIONS: Readonly<Record<string, readonly [string, string]>> = {
  'a choice of two': ['const f = k > 0. ? inc : dec;', 'f()'],
  'an element of a list': ['const fs = [inc, dec];', 'fs[0]()'],
  'an element of a list at an index': ['const fs = [inc, dec]; let i: u32 = 1;', 'fs[i]()'],
  'a field': ['const w = new Box(inc);', 'w.f()'],
  'a field that a method calls': ['const w = new Box(inc);', 'w.go()'],
  'a value that a call returns': ['const f = choose(k > 0., inc, dec);', 'f()'],
  'a variable that an if assigns': ['let f = inc; if (k > 0.) { f = dec; }', 'f()'],
  'an argument': ['', 'run(k > 5. ? inc : dec)'],
  'a callback': [
    `const xs: array<f32, 2> = [1., 2.];
     const up = (x: f32): f32 => { k += x; return k; };
     const down = (x: f32): f32 => { k -= x; return k; };`,
    'xs.map(k > 0. ? up : down)[1]',
  ],
};

describe('a call of a function value stays behind a read of the variable it captures', () => {
  for (const [name, [before, call]] of Object.entries(HELD_FUNCTIONS))
    for (const [form, value] of [
      ['a write of its argument', `k * 100. + more(mk(${call}))`],
      ['an object literal', `takePair({ v: ${call}, w: k }) * 10. + k`],
    ] as const)
      it(`${name}, in ${form}`, () => {
        agreesWithTypeScript(
          `let k: f32 = 1.;
           const inc = (): f32 => { k += 1.; return k; };
           const dec = (): f32 => { k -= 1.; return k; };
           ${before}
           return ${value};`,
          HELD,
        );
      });
});

describe('a call of a function value in the index of a compound assignment', () => {
  it('runs once', () => {
    agreesWithTypeScript(
      `let k: f32 = 1.;
       const inc = (): f32 => { k += 1.; return k; };
       const dec = (): f32 => { k -= 1.; return k; };
       const f = k > 0. ? inc : dec;
       const q = mk(3.);
       q[u32(f()) % 2].v += 1.;
       return k * 100. + q[0].v * 10. + q[1].v;`,
      HELD,
    );
  });
});

describe('a call that writes a storage texture', () => {
  const kernel = (value: string): string => `"use typeshade";
${HELPERS}
declare const st: texture_storage_2d<"r32float", "read_write">;
declare const buf: storage<array<f32>, "read_write">;
function put(): f32 { textureStore(st, vec2i(0, 0), vec4(5., 0., 0., 0.)); return 1.; }
@compute([1]) export function main(): void { buf[0] = ${value}; }
`;
  const emitted = (value: string): string => {
    const { result } = bothTake(kernel(value), { allowedWarnings: [NO_LIBRARY_WARNING] });
    const wgsl = result.wgsl ?? '';
    return wgsl.slice(wgsl.indexOf('fn main('));
  };

  it('stays behind a textureLoad on its left', () => {
    const main = emitted('textureLoad(st, vec2i(0, 0)).x * 100. + more(mk(put()))');
    expect(main.indexOf('textureLoad(')).toBeGreaterThan(0);
    expect(main.indexOf('textureLoad(')).toBeLessThan(main.indexOf('put()'));
  });

  it('stays before a textureLoad on its right', () => {
    const main = emitted('put() * 100. + takePair({ v: textureLoad(st, vec2i(0, 0)).x, w: 0. })');
    expect(main.indexOf('put()')).toBeGreaterThan(0);
    expect(main.indexOf('put()')).toBeLessThan(main.indexOf('textureLoad('));
  });
});

describe('a value held in a statement of its own runs in its written place', () => {
  for (const [name, body] of Object.entries(PROGRAMS))
    it(name, () => {
      agreesWithTypeScript(body, HELPERS);
    });
});

describe('a statement that the lowering moves', () => {
  const module = (statement: Stmt): readonly FuncDecl[] => [
    { name: 'f', params: [], ret: f32T, body: [statement] } as unknown as FuncDecl,
  ];
  const moved = (): Stmt =>
    movedInto('_opt', { s: 'let', name: '_opt', expr: { op: 'lit', type: f32T, value: 1 } });

  it('belongs to the statement that it was moved out of, which gives it its place', () => {
    expect(() => stripMoved(module(moved()))).toThrow('"_opt" was moved out of its statement');
    const [held] = asOneUnit([moved()], []);
    expect(() => stripMoved(module(held!))).not.toThrow();
  });
});
