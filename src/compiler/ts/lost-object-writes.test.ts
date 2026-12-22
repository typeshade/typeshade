// Verifies: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import { load } from '../../testing/growing-load.js';

const HEAD = `"use typeshade";
class In { w: f32 = 0.; }
class Cell {
  v: f32 = 0.;
  inner: In = new In();
  tick(): void { this.v += 1.; }
  self(): Cell { return this; }
}
function set(c: Cell): void { c.v = 3.; }
function bump(s: f32, c: Cell): f32 { c.v += 1.; return s + c.v; }
function over(c: Cell): bool { c.v += 1.; return c.v > 5.; }
`;

const ENTRY = `
declare const out: storage<array<f32>, 'read_write'>;
@compute([1]) export function main(): void { out[0] = run(); }
`;

const CELL = 'const d = new Cell(); const e = new Cell(); d.v = 1.; e.v = 2.;';
const CELLS = 'const q: array<Cell, 2> = [new Cell(), new Cell()];';

const called = (declarations: string, body: string): string =>
  `${HEAD}${declarations}\nfunction run(): f32 { ${body} }${ENTRY}`;

const later = (name: string): string =>
  `"${name}" is assigned another object here, and a later write may still reach the object it ` +
  `named until now. A name that names one object on one path and another object on another is ` +
  `not supported yet (change 0142, stage 2). Declare a local for the other object.`;

const forLoop = (fn: string, parameter: string, why: string, call: string): string =>
  `"${fn}" writes its parameter "${parameter}", and ${why}, which "${call}" does not support yet ` +
  `(change 0142, stage 2). Write a for loop that calls "${fn}".`;

const copied = (name: string): string =>
  `Cannot write through parameter "${name}": this kind of function does not take the caller's ` +
  `object yet (change 0142, stage 2). A function of the file or of a namespace does: move the ` +
  `write there, or return the new value.`;

const written = (source: string, name: string): readonly string[] =>
  compile(source)
    .module.funcs.filter((f) => f.name === name)
    .flatMap((f) => f.params.filter((p) => p.mode === 'inout').map((p) => p.name));

const valueOf = async (source: string): Promise<number> => {
  bothTake(source);
  const m = await load(source.replace('function run()', 'export function run()'));
  try {
    return (await m.call.run!()) as number;
  } finally {
    m.dispose();
  }
};

describe('a parameter assigned whole on some paths only (#2814)', () => {
  const some: readonly (readonly [string, string])[] = [
    ['an if with no else', 'if (n > 0) { c = new Cell(); } c.v = 5.;'],
    ['the other arm', 'if (n > 0) { c = new Cell(); } else { c.v = 5.; }'],
    ['a loop that may not run', 'for (let i: u32 = 0; i < n; i++) { c = new Cell(); } c.v = 5.;'],
    [
      'one clause of a switch',
      'switch (n) { case 1: { c = new Cell(); break; } default: { } } c.v = 5.;',
    ],
    [
      'a clause that breaks first',
      'switch (n) { default: { if (n > 1) { break; } c = new Cell(); } } c.v = 5.;',
    ],
    ['a local function that no one calls', 'const f = (): void => { c = new Cell(); }; c.v = 5.;'],
    ['a write by a function', 'if (n > 0) { c = new Cell(); } set(c);'],
    ['a write by a method', 'if (n > 0) { c = new Cell(); } c.tick();'],
  ];
  it.each(some)('refuses %s', (_, body) => {
    bothRefuse(
      called(`function h(c: Cell, n: u32): void { ${body} }`, `${CELL} h(d, 0); return d.v;`),
      'TS8099',
      later('c'),
    );
  });

  it('refuses it for an array', () => {
    bothRefuse(
      called(
        'function h(q: array<f32, 2>, n: u32): void { if (n > 0) { q = [0., 0.]; } q[0] = 5.; }',
        'const q: array<f32, 2> = [1., 2.]; h(q, 0); return q[0];',
      ),
      'TS8099',
      later('q'),
    );
  });

  const always: readonly (readonly [string, string])[] = [
    ['first', 'c = new Cell(); c.v = 5.;'],
    ['after an early return', 'if (n > 7) { return; } c = new Cell(); c.v = 5.;'],
    ['in both arms', 'if (n > 0) { c = new Cell(); } else { c = new Cell(); } c.v = 5.;'],
    [
      'in every clause',
      'switch (n) { case 1: { c = new Cell(); break; } default: { c = new Cell(); } } c.v = 5.;',
    ],
    ['in the arm that writes', 'if (n > 0) { c = new Cell(); c.v = 5.; }'],
  ];
  it.each(always)('runs an assignment %s, and keeps the object', async (_, body) => {
    expect(
      await valueOf(
        called(`function h(c: Cell, n: u32): void { ${body} }`, `${CELL} h(d, 1); return d.v;`),
      ),
    ).toBe(1);
  });
});

describe('a second name from a choice (#2814)', () => {
  const choices: readonly (readonly [string, string, string, number])[] = [
    ['a name', 'const k = c ?? e; k.v = 5.;', CELL + ' h(d, e); return d.v * 10. + e.v;', 52],
    ['a let name', 'let k = c ?? e; k.v = 5.;', CELL + ' h(d, e); return d.v * 10. + e.v;', 52],
    [
      'a part',
      'const k = c.inner ?? e.inner; k.w = 5.;',
      CELL + ' h(d, e); return d.inner.w * 10. + e.inner.w;',
      50,
    ],
    ['a method', 'const k = c ?? e; k.tick();', CELL + ' h(d, e); return d.v * 10. + e.v;', 22],
  ];
  it.each(choices)('writes the object through %s', async (_, body, run, value) => {
    const source = called(`function h(c: Cell, e: Cell): void { ${body} }`, run);
    expect(written(source, 'h')).toContain('c');
    expect(await valueOf(source)).toBe(value);
  });
});

describe('a function handed to an array method by its name (#2814)', () => {
  const methods: readonly (readonly [string, string, number])[] = [
    ['forEach', 'q.forEach(set);', 33],
    ['some', 'const b = q.some(over);', 11],
    ['reduce', 'const s = q.reduce(bump, 0.);', 11],
    ['forEach on a second name', 'const k = q; k.forEach(set);', 33],
  ];
  it.each(methods)('writes each element through %s', async (_, body, value) => {
    const source = called(
      `function h(q: array<Cell, 2>): void { ${body} }`,
      `${CELLS} h(q); return q[0].v * 10. + q[1].v;`,
    );
    expect(written(source, 'h')).toEqual(['q']);
    expect(await valueOf(source)).toBe(value);
  });

  it('writes the elements for a function of a namespace', async () => {
    const source = called(
      `namespace N {
         function put(c: Cell): void { c.v = 4.; }
         export function h(q: array<Cell, 2>): void { q.forEach(put); }
       }`,
      `${CELLS} N.h(q); return q[0].v * 10. + q[1].v;`,
    );
    expect(written(source, 'N_h')).toEqual(['q']);
    expect(await valueOf(source)).toBe(44);
  });

  it('writes the field of the object a method runs on', async () => {
    expect(
      await valueOf(
        called(
          `class Box {
             cells: array<Cell, 2> = [new Cell(), new Cell()];
             all(): void { this.cells.forEach(set); }
           }`,
          'const b = new Box(); b.all(); return b.cells[0].v * 10. + b.cells[1].v;',
        ),
      ),
    ).toBe(33);
  });

  it('refuses the array that a call gives back', () => {
    bothRefuse(
      called(
        `class Box {
           cells: array<Cell, 2> = [new Cell(), new Cell()];
           me(): Box { return this; }
         }`,
        'const b = new Box(); b.me().cells.forEach(set); return b.cells[0].v;',
      ),
      'TS8099',
      forLoop(
        'set',
        'c',
        '"b.me().cells" may be an array that already has a name',
        'b.me().cells.forEach',
      ),
    );
  });

  it("refuses a kernel function's array with no size", () => {
    bothRefuse(
      `${HEAD}export function k(q: array<Cell>): void { q.forEach(set); }`,
      'TS8099',
      forLoop('set', 'c', '"q" is an array of the host with no size', 'q.forEach'),
    );
  });
});

describe('a method called on a returned this (#2814)', () => {
  it('writes the object', async () => {
    const source = called(
      'function h(c: Cell, q: array<Cell, 2>): void { c.self().tick(); q[1].self().tick(); }',
      `${CELL} ${CELLS} h(d, q); return d.v * 10. + q[1].v;`,
    );
    expect(written(source, 'h')).toEqual(['c', 'q']);
    expect(await valueOf(source)).toBe(21);
  });
});

describe('a function that takes values, and writes a second name of a part (#2814)', () => {
  const parts: readonly (readonly [string, string])[] = [
    ['a field', 'const k = c.inner; k.w = 1.;'],
    ['a choice', 'const k = c ?? c; k.v = 1.;'],
    ['a method', 'const k = c ?? c; k.tick();'],
    ['a returned this', 'c.self().tick();'],
  ];
  it.each(parts)('refuses %s in a method', (_, body) => {
    bothRefuse(
      called(
        `class M { go(c: Cell): void { ${body} } }`,
        `${CELL} const m = new M(); m.go(d); return d.v;`,
      ),
      'TS8018',
      copied('c'),
    );
  });

  it('refuses it in a local function', () => {
    bothRefuse(
      called(
        '',
        `${CELL} const g = (c: Cell): void => { const k = c.inner; k.w = 1.; }; g(d); return d.v;`,
      ),
      'TS8018',
      copied('c'),
    );
  });
});

describe('a host call of a function that writes its object (#2814)', () => {
  const forms: readonly (readonly [string, string])[] = [
    ['a choice', 'export function k(c: Cell, e: Cell): void { const d = c ?? e; d.v = 5.; }'],
    ['a returned this', 'export function k(c: Cell): void { c.self().tick(); }'],
    ['an array method', 'export function k(q: array<Cell, 2>): void { q.forEach(set); }'],
  ];
  it.each(forms)('is refused for %s', async (_, source) => {
    bothTake(HEAD + source);
    await expect(load(HEAD + source).then((m) => m.call.k!({ v: 1 }, { v: 2 }))).rejects.toThrow(
      "is the caller's object, which the function writes",
    );
  });
});
