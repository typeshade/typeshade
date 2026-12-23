// Verifies: Rule 7.9, Rule 7.10, Rule 8.8, Rule 8.18, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { agreesWithTypeScript } from '../../testing/typescript-value.js';

const CALLEES = {
  'hands its parameter on': 'p.forEach(set);',
  'writes its parameter itself': 'p[0].v = 3.;',
} as const;

const head = (write: string): string => `
class Cell { v: f32 = 0.; a: array<f32, 2> = [0., 0.]; tick(): void { this.v += 1.; } rd(): f32 { return this.v; } }
class Holder {
  q: array<Cell, 2> = [new Cell(), new Cell()];
  get g(): f32 { return this.q[0].v; }
  set g(v: f32) { this.q[0].v = v; }
  add(k: f32): f32 { return this.q[0].v + k; }
  push(k: f32): Holder { this.q[0].v += k; return this; }
}
type Tag = { k: 'a'; x: f32 } | { k: 'b'; y: f32 };
function set(c: Cell): void { c.v = 3.; }
function two(a: Cell, b: Cell): void { a.v += 10.; b.v += 100.; }
function touch(d: Cell): array<Cell, 2> { d.v += 1.; return [new Cell(), new Cell()]; }
function mk(d: Cell): array<Cell, 2> { const r: array<Cell, 2> = [new Cell(), new Cell()]; r[1].v = d.v; return r; }
function over(c: Cell): bool { c.v += 1.; return c.v > 4.; }
function add(c: Cell): void { c.v += 1.; }
function more(p: array<Cell, 2>): f32 { p.forEach(add); return p[0].v; }
function at(p: array<Cell, 2>): u32 { ${write} return 0; }
function fl(p: array<Cell, 2>): f32 { ${write} return p[0].v; }
function li(p: array<Cell, 2>): array<f32, 2> { ${write} return [p[0].v, 1.]; }
function hold(p: array<Cell, 2>): Holder { ${write} return new Holder(); }
function some(p: array<Cell, 2>): bool { ${write} return p[0].v > 2.; }
function maybe(p: array<Cell, 2>): f32 | undefined { ${write} return p[0].v; }
function cell(p: array<Cell, 2>): Cell | undefined { ${write} return new Cell(); }
function pair(p: array<Cell, 2>): array<f32, 2> | undefined { ${write} return [p[0].v, 1.]; }
function step(c: Cell): f32 { c.v += 1.; return c.v; }
function three(a: f32, b: f32, c: f32): f32 { return a + b * 2. + c * 3.; }
function app(g: (x: f32) => f32, x: f32): f32 { return g(x); }
`;

const program = (body: string): string => `
  const d = new Cell(); const e = new Cell(); d.v = 1.; e.v = 2.;
  const q: array<Cell, 2> = [new Cell(), new Cell()]; q[0].v = 7.; q[1].v = 8.;
  const hs: array<Holder, 2> = [new Holder(), new Holder()];
  const fs: array<f32, 3> = [1., 2., 3.];
  ${body}
  return d.v + e.v * 31. + d.a[1] * 61. + q[0].v * 301. + q[1].v * 701. + hs[0].g * 5. + fs[0] * 11. + fs[1] * 13.;`;

type Case = readonly [name: string, body: string];

const ONCE: readonly Case[] = [
  ['a field write', 'q[at(touch(d))].v = 4.;'],
  ['+=', 'q[at(touch(d))].v += 4.;'],
  ['++', 'q[at(touch(d))].v++;'],
  ['a read', 'e.v = q[at(touch(d))].v;'],
  ['a scalar element', 'fs[at(touch(d))] = 4.;'],
  ['a whole element', 'q[at(touch(d))] = new Cell();'],
  ['a method call', 'q[at(touch(d))].tick();'],
  ['a method that gives a value', 'e.v = hs[at(touch(d))].add(2.);'],
  ['a method of a new object', 'e.v = hold(touch(d)).add(2.);'],
  ['a method that writes and gives a value', 'e.v = hs[at(touch(d))].push(2.).g;'],
  ['a chain of methods', 'hs[0].push(fl(touch(d))).push(3.);'],
  ['a getter', 'e.v = hs[at(touch(d))].g;'],
  ['a setter', 'hs[at(touch(d))].g = 4.;'],
  ['a reference argument', 'set(q[at(touch(d))]);'],
  ['a second name', 'const z = q[at(touch(d))]; z.v = 4.;'],
  ['the receiver of forEach', 'hs[at(touch(d))].q.forEach(set);'],
  ['the receiver of map', 'const z = li(touch(d)).map((k) => k + 1.); e.v = z[0];'],
  ['the receiver of reduce', 'e.v = li(touch(d)).reduce((s, k) => s + k, 1.);'],
  ['the receiver of some', 'e.v = li(touch(d)).some((k) => k > 2.) ? 1. : 2.;'],
  ['the object of ?.', 'e.v = (cell(touch(d))?.v ?? 9.) + d.v;'],
  ['the object of ?. and [ ]', 'e.v = pair(touch(d))?.[at(touch(d))] ?? 9.;'],
  ['a list with no type', 'const s = [fl(touch(d)), 2.]; e.v = s[0];'],
  ['the start of a for', 'for (let i = fl(touch(d)); i < 5.; i += 1.) { e.v += 1.; }'],
  [
    'a union in an array',
    "const zs: array<Tag, 2> = [{ k: 'a', x: 1. }, { k: 'b', y: 2. }]; const z = zs[at(touch(d))]; if (z.k === 'a') { e.v = z.x; }",
  ],
];

const IN_TURN: readonly Case[] = [
  ['a sum', 'e.v = d.v + fl(touch(d));'],
  ['a sum with reads on both sides', 'e.v = d.v * 2. + fl(touch(d)) + d.v;'],
  ['two calls', 'e.v = fl(touch(d)) + d.v + fl(touch(d));'],
  ['arguments', 'e.v = three(d.v, fl(touch(d)), d.v);'],
  ['a call that reads the object', 'e.v = d.rd() + fl(touch(d));'],
  ['a call that writes the object', 'e.v = step(d) * 100. + fl(touch(d)) * d.v;'],
  ['a comparison', 'e.v = d.v > fl(touch(d)) - 1.5 ? 1. : 2.;'],
  ['a list', 'const s: array<f32, 2> = [d.v, fl(touch(d))]; e.v = s[0] + s[1] * 10.;'],
  ['+= on a field the argument writes', 'd.v += fl(touch(d));'],
  ['*= on a field the argument writes', 'd.v *= fl(touch(d));'],
  ['an index the argument writes', 'fs[u32(d.v) - 1] = fl(touch(d));'],
  ['an index the argument writes, with +=', 'fs[u32(d.v) - 1] += fl(touch(d));'],
  ['an index that a call writes', 'd.a[u32(step(d)) - 1] += fl(touch(d)) * d.v;'],
  ['one arm of ?:', 'e.v = d.v > 0. ? d.v + fl(touch(d)) : 0.;'],
  ['the right side of &&', 'e.v = d.v > 0. && d.v + fl(touch(d)) > 4.5 ? 1. : 2.;'],
  ['??', 'e.v = d.v + (maybe(touch(d)) ?? 1.);'],
  ['two declarators', 'const a = d.v, b = fl(touch(d)); e.v = a + b * 10.;'],
  ['a chain of calls', 'hs[0].push(d.v).push(fl(touch(d))).push(d.v);'],
  ['a list assignment', '[d.a[u32(d.v) - 1], d.v] = [fl(touch(d)), d.v];'],
  ['a place handed by reference', 'two(q[u32(d.v) - 1], hs[at(touch(d))].q[1]);'],
  ['else if, not reached', 'if (d.v > 0.) { e.v = 1.; } else if (some(touch(d))) { e.v = 4.; }'],
  ['else if, reached', 'if (d.v > 3.) { e.v = 1.; } else if (some(touch(d))) { e.v = 4.; }'],
  [
    'else if after else if',
    'if (d.v > 3.) { e.v = 1.; } else if (d.v + fl(touch(d)) > 9.) { e.v = 4.; } else if (d.v + fl(touch(d)) > 4.5) { e.v = 5.; } else { e.v = 6.; }',
  ],
];

const EACH_TURN: readonly Case[] = [
  ['a while', 'while (d.v + fl(touch(d)) < 9.) { e.v += 1.; }'],
  ['a new array each turn', 'while (more([new Cell(), new Cell()]) + e.v < 5.) { e.v += 1.; }'],
  ['a for', 'for (let i = 0; f32(i) + fl(touch(d)) < 8.; i++) { e.v += d.v; }'],
  ['a bound', 'for (let i = 0; i < i32(fl(touch(d))); i++) { e.v += d.v; }'],
  [
    'a while with continue and break',
    'let i = 0.; while (i + fl(touch(d)) < 9.) { i += 1.; if (i == 2.) { continue; } if (i == 5.) { break; } e.v += d.v; }',
  ],
  [
    'a for with a switch that continues',
    'for (let i = 0; f32(i) + fl(touch(d)) < 8.; i++) { switch (i) { case 2: continue; case 3: e.v += 100.; break; default: e.v += d.v; } }',
  ],
  [
    'the right of &&',
    'while (e.v < 3. && fl(touch(d)) > 0.) { e.v += 1.; } e.v = e.v * 10. + d.v;',
  ],
  ['the right of ||', 'while (e.v < 3. || fl(touch(d)) + d.v < 7.) { e.v += 1.; }'],
  ['one arm of ?:', 'while ((e.v < 3. ? d.v : fl(touch(d)) + d.v) < 7.) { e.v += 1.; }'],
  [
    'a loop in a loop',
    'while (d.v + fl(touch(d)) < 12.) { while (d.v + fl(touch(d)) < 8.) { e.v += 1.; } e.v += 10.; }',
  ],
  ['a new array asked with some', 'while (!mk(d).some(over)) { d.v += 1.; e.v += 1.; }'],
  ['an update', 'for (let i = 0.; i < 9.; i += fl(touch(d))) { e.v += d.v; }'],
  [
    'an update after continue',
    'for (let i = 0; i < 9; i += i32(fl(touch(d)))) { if (i == 3) { continue; } e.v += d.v; }',
  ],
  ['an arrow function', 'const f = (k: f32): f32 => k + d.v + fl(touch(d)); e.v = f(1.) + f(d.v);'],
  [
    'a function handed to map',
    'const m = fs.map((k) => k + d.v * fl(touch(d))); e.v = m[0] + m[2];',
  ],
  ['a function handed to forEach', 'fs.forEach((k) => e.v += fl(touch(d)) + d.v);'],
];

for (const [callee, write] of Object.entries(CALLEES)) {
  describe(`a call whose callee ${callee}`, () => {
    it.each(ONCE)('runs its argument once in %s', (_, body) => {
      agreesWithTypeScript(program(body), head(write));
    });

    it.each(IN_TURN)('runs its argument in its turn in %s', (_, body) => {
      agreesWithTypeScript(program(body), head(write));
    });

    it.each(EACH_TURN)('makes its argument again on each turn in %s', (_, body) => {
      agreesWithTypeScript(program(body), head(write));
    });
  });
}

const HELD = `
let ga: array<f32, 2> = [1., 2.];
let gz: array<f32, 2> = [1., 2.];
let g: f32 = 0.;
function maybe(): f32 | undefined { ga = [31., 41.]; return 7.; }
function setG(): f32 | undefined { g = 31.; return 7.; }
function setFirst(): f32 | undefined { ga[0] = 9.; return 7.; }
`;

describe('a call behind ??', () => {
  it.each([
    ['a sum', 'return ga[0] + (maybe() ?? 3.);'],
    ['a list', '[gz[i32(maybe() ?? 1.) - 7], gz[1]] = [ga[0], 5.]; return gz[0];'],
    ['a list with a name', '[g, gz[i32(setG() ?? 1.) - 6]] = [5., 7.]; return g + gz[1] * 100.;'],
    [
      'a list with an element',
      '[ga[0], gz[i32(setFirst() ?? 1.) - 7]] = [5., 7.]; return ga[0] + gz[0] * 100.;',
    ],
  ])('runs in its turn in %s', (_, body) => {
    agreesWithTypeScript(body, HELD);
  });
});

describe('a call whose argument is run once', () => {
  it('runs it once beside a function value', () => {
    agreesWithTypeScript(
      program('const g = (x: f32): f32 => x + fl(q); e.v = app(g, fl(touch(d)));'),
      head('p.forEach(set);'),
    );
  });

  it('does not run the right side of ?? that is never read', () => {
    agreesWithTypeScript(program('e.v = fs[0] ?? fl(touch(d));'), head('p.forEach(set);'));
  });

  it('keeps the place of a module variable that the callee writes', () => {
    agreesWithTypeScript(
      program('e.v = total + bump([new Cell(), new Cell()]) + total * 10.;'),
      head('p.forEach(set);') +
        'let total: f32 = 1.;\nfunction bump(p: array<Cell, 2>): f32 { p.forEach(set); total += 1.; return p[0].v; }\n',
    );
  });
});

const ABSENT = `
class Inner { d: f32 = 4.; }
class Outer { i: Inner = new Inner(); v: array<f32, 2> = [1., 2.]; }
function root(x: f32): Outer | undefined { if (x < 0.) { return undefined; } return new Outer(); }
`;

describe('?. on the result of a call, with a value for the absent case', () => {
  it.each([
    ['a field of a field', 'root(x)?.i.d ?? 7.'],
    ['an element of a field', 'root(x)?.v[1] ?? 5.'],
    ['a field of an object', '(root(x)?.i ?? new Inner()).d'],
  ])('gives that value in %s', (_, read) => {
    agreesWithTypeScript(
      'return at(-1.) * 10. + at(1.);',
      `${ABSENT}function at(x: f32): f32 { return ${read}; }\n`,
    );
  });
});
