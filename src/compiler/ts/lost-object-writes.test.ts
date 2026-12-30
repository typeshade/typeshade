// Verifies: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { FuncDecl } from '../../core/ir/nodes.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { refuseLostObjectWrites } from './lower/caller-object-writes.js';
import { parseSourceFile } from './program/source-file.js';
import { load, type Call } from '../../testing/growing-load.js';

const HEAD = `"use typeshade";
class In { w: f32 = 0.; }
class Cell {
  v: f32 = 0.;
  inner: In = new In();
  tick(): void { this.v += 1.; }
  self(): Cell { return this; }
  look(): f32 { return this.v; }
  get next(): f32 { this.v += 9.; return this.v; }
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

const after = (name: string): string =>
  `"${name}" is assigned another object here, after a write to the object it named until now. A ` +
  `name that stops naming the caller's object part of the way through is not supported yet ` +
  `(change 0142, stage 2). Declare a local for the other object.`;

const forLoop = (fn: string, parameter: string, why: string, call: string): string =>
  `"${fn}" writes its parameter "${parameter}", and ${why}, which "${call}" does not support yet ` +
  `(change 0142, stage 2). Write a for loop that calls "${fn}".`;

const TAKE =
  `Write this function as a function of the file or of a namespace with no type parameter, which ` +
  `takes the caller's object, or return the new value.`;

const copied = (name: string): string =>
  `Cannot write through parameter "${name}": this kind of function does not take the caller's ` +
  `object yet (change 0142, stage 2). ${TAKE}`;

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
    [
      'one clause of a switch with no default',
      'switch (n) { case 1: { c = new Cell(); break; } } c.v = 5.;',
    ],
    [
      'two labels of one clause',
      'switch (n) { case 1: case 2: { c = new Cell(); break; } default: { } } c.v = 5.;',
    ],
    [
      'a loop that breaks first',
      'for (let i: u32 = 0; i < 2; i++) { if (n > 0) { break; } c = new Cell(); } c.v = 5.;',
    ],
    [
      'a loop that continues first',
      'for (let i: u32 = 0; i < 2; i++) { if (n > 0) { continue; } c = new Cell(); } c.v = 5.;',
    ],
    ['a local function that no one calls', 'const f = (): void => { c = new Cell(); }; c.v = 5.;'],
    ['a write by a function', 'if (n > 0) { c = new Cell(); } set(c);'],
    ['a write by a method', 'if (n > 0) { c = new Cell(); } c.tick();'],
    ['a write by a getter', 'if (n > 0) { c = new Cell(); } const z = c.next;'],
    [
      'a write in a local function',
      'if (n > 0) { c = new Cell(); } const f = (): void => { c.v = 5.; }; f();',
    ],
    [
      'a loop that ends before',
      'while (true) { if (n > 1) { break; } c = new Cell(); break; } c.v = 5.;',
    ],
    [
      'several assignments, with one message',
      'if (n > 0) { c = new Cell(); } if (n > 1) { c = new Cell(); } c.v = 1.; c.v = 2.;',
    ],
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
    ['in a while (true) that breaks', 'while (true) { c = new Cell(); break; } c.v = 5.;'],
    ['in a for (;;) that breaks', 'for (;;) { c = new Cell(); break; } c.v = 5.;'],
    [
      'in the arm that does not break',
      'while (true) { if (n > 1) { break; } else { c = new Cell(); } c.v = 5.; break; }',
    ],
    [
      'in the arm that does not continue',
      'for (let i: u32 = 0; i < 2; i++) { if (i < n) { continue; } else { c = new Cell(); } c.v = 5.; }',
    ],
    [
      'in a loop with a constant count',
      'for (let i: u32 = 0; i < 2; i++) { c = new Cell(); } c.v = 5.;',
    ],
    [
      'in both arms of a clause',
      `switch (n) {
         case 1: { if (n > 0) { c = new Cell(); break; } else { c = new Cell(); break; } }
         default: { c = new Cell(); }
       }
       c.v = 5.;`,
    ],
    ['in a local function', 'const f = (): void => { c = new Cell(); }; f(); c.v = 5.;'],
    ['before a function declared later', 'c = new Cell(); f(); function f(): void { c.v = 5.; }'],
    ['before a read by a method', 'if (n > 0) { c = new Cell(); } const z = c.look();'],
    [
      'before a local function that reads',
      'if (n > 0) { c = new Cell(); } const set = (d: Cell): f32 => d.v; const z = set(c);',
    ],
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

describe('a getter that writes its object (#2814)', () => {
  const reads: readonly (readonly [string, string, string])[] = [
    ['a parameter', 'function h(q: array<Cell, 2>): f32 { return q[0].next; }', 'q'],
    ['a second name', 'function h(q: array<Cell, 2>): f32 { const k = q[0]; return k.next; }', 'q'],
    [
      'a loop name',
      'function h(q: array<Cell, 2>): f32 { let s = 0.; for (const k of q) { s = k.next; } return s; }',
      'q',
    ],
  ];
  it.each(reads)('writes the object of the caller through %s', async (_, h, name) => {
    const source = called(h, `${CELLS} const s = h(q); return q[0].v * 10. + s;`);
    expect(written(source, 'h')).toEqual([name]);
    expect(await valueOf(source)).toBe(99);
  });

  it('refuses an assignment after the read', () => {
    bothRefuse(
      called(
        'function h(c: Cell): f32 { const z = c.next; c = new Cell(); return z; }',
        `${CELL} const z = h(d); return d.v;`,
      ),
      'TS8099',
      after('c'),
    );
  });

  it('refuses a loop name that is assigned on some paths', () => {
    bothRefuse(
      called(
        `function h(q: array<Cell, 2>, n: u32): f32 {
           let s = 0.;
           for (let k of q) { if (n > 0) { k = new Cell(); } s += k.next; }
           return s;
         }`,
        `${CELLS} return h(q, 1);`,
      ),
      'TS8099',
      later('k'),
    );
  });

  it('reads the class of the object, not the name of the getter', () => {
    const source = called(
      `class Still { v: f32 = 2.; get next(): f32 { return this.v; } }
       function h(c: Still): f32 { return c.next; }`,
      'return h(new Still());',
    );
    bothTake(source);
    expect(written(source, 'h')).toEqual([]);
  });

  it('refuses it for a class of an imported file', () => {
    const readDocument = (path: string): string | undefined =>
      path.endsWith('lib.shade.ts')
        ? `"use typeshade";
export class Far { v: f32 = 0.; get next(): f32 { this.v += 1.; return this.v; } }`
        : undefined;
    bothRefuse(
      `"use typeshade";
import { Far } from './lib.shade';
export function h(c: Far, n: u32): f32 { if (n > 0) { c = new Far(); } return c.next; }`,
      'TS8099',
      later('c'),
      { fileName: '/a/a.shade.ts', compile: { readDocument } },
    );
  });
});

describe('a name that a namespace declares again (#2814)', () => {
  const inside: readonly (readonly [string, string, string])[] = [
    [
      'a call',
      `namespace N {
         function set(c: Cell): void { c.v = 40.; }
         export function go(q: array<Cell, 2>): void { set(q[0]); set(q[1]); }
       }`,
      'N.go(q);',
    ],
    [
      'a function handed to forEach',
      `namespace N {
         function set(c: Cell): void { c.v = 40.; }
         export function go(q: array<Cell, 2>): void { q.forEach(set); }
       }`,
      'N.go(q);',
    ],
    [
      'a function of another block',
      `namespace N { export function put(c: Cell): void { c.v = 40.; } }
       namespace N { export function go(q: array<Cell, 2>): void { q.forEach(put); } }`,
      'N.go(q);',
    ],
    [
      'a function of the namespace around',
      `namespace N {
         function set(c: Cell): void { c.v = 40.; }
         export namespace M { export function go(q: array<Cell, 2>): void { q.forEach(set); } }
       }`,
      'N.M.go(q);',
    ],
  ];
  it.each(inside)('runs the nearest one for %s', async (_, declarations, call) => {
    const source = called(declarations, `${CELLS} ${call} return q[0].v + q[1].v;`);
    expect(await valueOf(source)).toBe(80);
  });

  it('leaves the object when the nearest one only reads', () => {
    const source = called(
      `namespace N {
         function set(c: Cell): f32 { return c.v; }
         export function go(c: Cell, n: u32): f32 { if (n > 0) { c = new Cell(); } const z = set(c); return z; }
       }`,
      `${CELL} return N.go(d, 1);`,
    );
    bothTake(source);
    expect(written(source, 'N_go')).toEqual([]);
  });
});

describe('a second name from a choice, and the object it names (#2814)', () => {
  const replaced = (name: string, place: string): string =>
    `"${name}" names "${place}", and this statement puts another object there while "${name}" is ` +
    `still used. That is not supported yet (change 0142, stage 2). Read what you need from ` +
    `"${name}" before this statement.`;
  const wrong: readonly (readonly [string, string, string, string])[] = [
    [
      'its part',
      'c: Cell, e: Cell',
      'const k = c ?? e; const z = c.inner; k.inner = new In(); z.w = 5.;',
      'c.inner',
    ],
    [
      'the part of the first name',
      'c: Cell, e: Cell',
      'const k = c ?? e; const z = k.inner; c.inner = new In(); z.w = 5.;',
      'k.inner',
    ],
    [
      'an element',
      'q: array<Cell, 2>',
      'const k = q ?? q; const z = q[0]; k[0] = new Cell(); z.v = 5.;',
      'q[0]',
    ],
  ];
  it.each(wrong)('refuses a new object in %s', (_, params, body, place) => {
    bothRefuse(`${HEAD}function h(${params}): void { ${body} }`, 'TS8099', replaced('z', place));
  });

  it('writes an element of the first operand', async () => {
    const source = called(
      'function h(q: array<Cell, 2>): void { const k = q ?? q; const z = k[1]; z.tick(); set(z); z.tick(); }',
      `${CELLS} h(q); return q[1].v;`,
    );
    expect(await valueOf(source)).toBe(4);
  });

  it('writes the first operand alone', async () => {
    const source = called(
      'function h(c: Cell, e: Cell): void { const k = c ?? e; k.v = 5.; }',
      `${CELL} h(d, e); return d.v * 10. + e.v;`,
    );
    expect(written(source, 'h')).toEqual(['c']);
    expect(await valueOf(source)).toBe(52);
  });
});

describe('a value that a function writes, and an object that it does not (#2814)', () => {
  const SC = `"use typeshade";
class SC { v: f32 = 0.; vs: array<vec4, 2> = [vec4(0.), vec4(0.)]; }
`;
  const ptr = 'var _u0_x: vec4<f32> = (*c).vs[0u];\n  _u0_x.x = 5.0;';
  const only: readonly (readonly [string, string, string])[] = [
    [
      'an object the function makes',
      'const n = new SC(); const k = n ?? c; k.v = 5.; return k.v;',
      'fn main() {\n  out[0] = 5.0;\n}',
    ],
    [
      'a vector of the array',
      'let s = 0.; for (let x of c.vs) { x.x = 5.; s += x.x; } return s;',
      ptr,
    ],
    [
      'a vector of a choice',
      'let s = 0.; for (let x of c.vs ?? c.vs) { x.x = 5.; s += x.x; } return s;',
      ptr,
    ],
  ];
  const spaces = ['uniform<SC>', 'storage<SC>', "storage<SC, 'read_write'>"];
  it.each(
    only.flatMap(([name, body, emit]) => spaces.map((space) => [name, space, body, emit] as const)),
  )('takes %s, with the parameter in %s', (_, space, body, emit) => {
    const source = `${SC}declare const qs: ${space};
declare const out: storage<array<f32>, 'read_write'>;
function h(c: SC): f32 { ${body} }
@compute([1]) export function main(): void { out[0] = h(qs); }`;
    bothTake(source);
    const { wgsl } = compile(source);
    expect(wgsl).toContain(emit);
    const access = { 'uniform<SC>': 'uniform, SC', 'storage<SC>': 'storage, SC, read' }[space];
    if (emit === ptr)
      expect(wgsl).toContain(`fn h(c: ptr<${access ?? 'storage, SC, read_write'}>) -> f32 {`);
  });

  it('takes a loop over vectors after an assignment on one path', async () => {
    const source = called(
      `class VV { vs: array<vec3, 2> = [vec3(1., 1., 1.), vec3(1., 1., 1.)]; }
       function h(c: VV, n: u32): f32 {
         let s = 0.;
         if (n > 5) { c = new VV(); }
         for (let x of c.vs) { x.x = 5.; s += x.x; }
         return s;
       }`,
      'return h(new VV(), 1);',
    );
    expect(await valueOf(source)).toBe(10);
  });
});

describe('an array method on an asserted array (#2814)', () => {
  it.each(['q!', '(q as array<Cell, 2>)', '(q ?? z)'])('writes each element of %s', async (on) => {
    const source = called(
      `function h(q: array<Cell, 2>, z: array<Cell, 2>): void { ${on}.forEach(set); }`,
      `${CELLS} const z: array<Cell, 2> = [new Cell(), new Cell()]; h(q, z); return q[0].v * 10. + q[1].v + z[0].v;`,
    );
    expect(await valueOf(source)).toBe(33);
  });

  it('runs an accumulator that its function replaces with a new object', async () => {
    const source = called(
      `function ac(a: Cell, c: Cell): Cell { a.v += c.v; const n = new Cell(); n.v = a.v + 1.; return n; }
       function h(q: array<Cell, 2>): f32 { return q.reduce(ac, new Cell()).v; }`,
      `${CELLS} q[0].v = 2.; q[1].v = 3.; return h(q);`,
    );
    expect(await valueOf(source)).toBe(7);
  });
});

describe('the check of the lowered functions (#2814)', () => {
  it('refuses a write to a copy that the reading of the source missed', () => {
    const at = { op: 'param', name: 'c', type: { kind: 'struct', name: 'Cell' } } as const;
    const lowered: FuncDecl = {
      name: 'h',
      params: [{ name: 'c', type: at.type }],
      ret: { kind: 'void' },
      body: [
        {
          s: 'assign',
          target: { op: 'member', base: at, member: 'v', type: { kind: 'scalar', scalar: 'f32' } },
          expr: { op: 'lit', value: 5, type: { kind: 'scalar', scalar: 'f32' } },
        },
      ],
    } as unknown as FuncDecl;
    const sourceFile = parseSourceFile('a.ts', 'let a = 1;');
    const diagnostics: TsCompilerDiagnostic[] = [];
    refuseLostObjectWrites([lowered], () => sourceFile, sourceFile, diagnostics);
    expect(diagnostics.map((d) => `${d.code}: ${d.message}`)).toEqual([
      `TS8018: Cannot write through parameter "c": the write would change a copy, and the ` +
        `caller's object would keep its value. This form is not supported yet (change 0142, ` +
        `stage 2). Write the field through the parameter's own name, or return the new value.`,
    ]);
  });
});

describe('one message for one mistake (#2814)', () => {
  const one: readonly (readonly [string, string])[] = [
    ['??=', 'c ??= new Cell(); c.v = 5.;'],
    ['do…while', 'let i: u32 = 0; do { c = new Cell(); i += 1; } while (i < 1); c.v = 5.;'],
    ['a clause that falls through', 'switch (n) { case 0: c = new Cell(); case 1: c.v = 5.; }'],
  ];
  it.each(one)('says nothing more beside the refusal of %s', (_, body) => {
    const source = called(
      `function h(c: Cell, n: u32): void { ${body} }`,
      `${CELL} h(d, 0); return d.v;`,
    );
    const halves = bothHalves(source);
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).not.toContain('is assigned another object');
    expect(halves.editor).toEqual(halves.compiler);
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

  const starts: readonly (readonly [string, string, string, string, string])[] = [
    [
      'that has a name',
      'count',
      'q.reduce(count, e)',
      'the object it starts from may already have a name',
      'Write a for loop that calls "count".',
    ],
    [
      'that is the first element',
      'count',
      'q.reduce(count)',
      'with no start it starts from the first element of "q"',
      'Write a for loop that writes that element itself.',
    ],
    [
      'that the function does not give back',
      'last',
      'q.reduce(last, new Cell())',
      'it may return another object that already has a name',
      'Return "a" from "last".',
    ],
  ];
  it.each(starts)('refuses an accumulator %s', (_, fn, call, why, repair) => {
    bothRefuse(
      called(
        `function count(a: Cell, c: Cell): Cell { a.v += c.v; return a; }
         function last(a: Cell, c: Cell): Cell { a.v += 1.; return c; }`,
        `${CELL} ${CELLS} const r = ${call}; return r.v + e.v;`,
      ),
      'TS8099',
      `"${fn}" writes its parameter "a", and ${why}, which "q.reduce" does not support yet ` +
        `(change 0142, stage 2). ${repair}`,
    );
  });

  it('refuses the array of a function that writes it first', () => {
    bothRefuse(
      called(
        'function first(q: array<Cell, 2>): array<Cell, 2> { q[0].v = 9.; return q; }',
        `${CELLS} first(q).forEach(set); return q[0].v;`,
      ),
      'TS8099',
      forLoop('set', 'c', '"first(q)" may be an array that already has a name', 'first(q).forEach'),
    );
  });

  it('refuses the array of a function where a getter that writes would not run', () => {
    const file =
      'class G { n: f32 = 0.; get next(): bool { this.n += 1.; return true; } } ' +
      'function keep(q: array<Cell, 2>, b: bool): array<Cell, 2> { if (b) { return q; } return q; } ' +
      'function ask(q: array<Cell, 2>, g: G): array<Cell, 2> { if (g.next) { return q; } return q; }';
    for (const given of ['keep(q, g.next)', 'ask(q, g)'])
      bothRefuse(
        called(file, `${CELLS} const g = new G(); ${given}.forEach(set); return q[0].v + g.n;`),
        'TS8099',
        forLoop(
          'set',
          'c',
          `"${given}" may be an array that already has a name`,
          `${given}.forEach`,
        ),
      );
  });

  it('refuses the array of a function where another argument has an effect', () => {
    bothRefuse(
      called(
        'function keep(q: array<Cell, 2>, n: f32): array<Cell, 2> { return q; } ' +
          'function step(c: Cell): f32 { c.v += 1.; return c.v; }',
        `${CELL} ${CELLS} keep(q, step(d)).forEach(set); return q[0].v + d.v;`,
      ),
      'TS8099',
      forLoop(
        'set',
        'c',
        '"keep(q, step(d))" may be an array that already has a name',
        'keep(q, step(d)).forEach',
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

  it('names the parameter for a second name of the whole object', () => {
    bothRefuse(
      called(
        'class M { go(c: Cell): void { const k = c ?? c; k.v = 1.; } }',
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

describe('a function that hands its array to an array method (#2814)', () => {
  it('refuses a write of its own beside it in a method', () => {
    bothRefuse(
      called(
        'class M { go(q: array<Cell, 2>): void { q.forEach(set); q[0].v = 1.; } }',
        `${CELLS} new M().go(q); return q[0].v;`,
      ),
      'TS8018',
      [copied('q'), copied('q')],
    );
  });

  it('refuses it in a setter', () => {
    bothRefuse(
      called(
        `class M { n: f32 = 0.; set all(q: array<Cell, 2>) { q.forEach(set); this.n = 1.; } }`,
        'const m = new M(); m.all = [new Cell(), new Cell()]; return m.n;',
      ),
      'TS8018',
      copied('q'),
    );
  });

  it('refuses one array under two names', () => {
    bothRefuse(
      called(
        'class M { go(p: array<Cell, 2>, r: array<Cell, 2>): f32 { p.forEach(set); return r[0].v; } }',
        `${CELLS} return new M().go(q, q);`,
      ),
      'TS8074',
      'This call hands "q" to "M.go" twice, and "M.go" writes one of the two: one object under ' +
        'two names inside "M.go", which is not supported yet (change 0142, stage 2). Pass two ' +
        'variables, or give "M.go" one parameter for it.',
    );
  });

  it.each([
    ['reads the part it writes', 'return b.m + b.q[0].v;'],
    ['hands the object on', 'return whole(b);'],
    ['calls a method of the object', 'return b.read();'],
    ['reads an index that the write can change', 'return b.r[i32(b.q[0].v)];'],
    ['reads the object in a local function', 'const f = (): f32 => b.m; return f();'],
    ['writes the object too', 'b.m = 1.; return b.m;'],
  ])('refuses an object and a part of it where the function %s', (_, rest) => {
    bothRefuse(
      called(
        `class Box {
           q: array<Cell, 2> = [new Cell(), new Cell()]; m: f32 = 2.; r: array<f32, 4> = [0., 1., 2., 3.];
           read(): f32 { return this.m; }
         }
         function whole(b: Box): f32 { return b.m; }
         function go(b: Box, p: array<Cell, 2>): f32 { p[0].v = 1.; ${rest} }`,
        'const k = new Box(); return go(k, k.q);',
      ),
      'TS8074',
      'This call hands "k" to "go" twice, and "go" writes one of the two: one object under two ' +
        'names inside "go", which is not supported yet (change 0142, stage 2). Pass two ' +
        'variables, or give "go" one parameter for it.',
    );
  });

  it('refuses its own part under this', () => {
    bothRefuse(
      called(
        `class M {
           q: array<Cell, 2> = [new Cell(), new Cell()];
           go(p: array<Cell, 2>): f32 { p.forEach(set); return this.q[0].v; }
         }`,
        'const m = new M(); return m.go(m.q);',
      ),
      'TS8074',
      'This call hands "m" to "M.go" twice, and "M.go" writes one of the two: one object under ' +
        'two names inside "M.go", which is not supported yet (change 0142, stage 2). Pass two ' +
        'variables, or give "M.go" one parameter for it.',
    );
  });

  it('refuses a method that hands its object to a function of the file that writes it', () => {
    bothRefuse(
      called(
        'class M { go(q: array<Cell, 2>): void { first(q); } } function first(q: array<Cell, 2>): void { q[0].v = 5.; }',
        `${CELLS} new M().go(q); return q[0].v;`,
      ),
      'TS8073',
      '"first" writes its parameter "q", the caller\'s object (q: array<Cell, 2>), and "q" is a ' +
        "parameter that holds a copy of its caller's value, which this function cannot hand on as " +
        `a place. ${TAKE}`,
    );
  });

  it('refuses a method that hands its object to a constructor that writes it', () => {
    bothRefuse(
      called(
        'class K { constructor(q: array<Cell, 2>) { q.forEach(set); } } class M { go(q: array<Cell, 2>): void { const k = new K(q); } }',
        `${CELLS} new M().go(q); return q[0].v;`,
      ),
      'TS8099',
      '"q" already has a name, and this statement gives it a second place. One object under two ' +
        'names is not supported yet (change 0142, stage 3). Build a new object for the second place.',
    );
  });
});

const notCallable = (fn: string, parameter: string): string =>
  `${fn} cannot be called from host code: parameter "${parameter}" is the caller's object, ` +
  `which the function writes, and a host call of it is not supported yet (change 0142, stage ` +
  `2); call it from a function of the module`;

describe('a host call of a function that writes its object (#2814)', () => {
  it('is refused for a method that hands its array to an array method', async () => {
    const source = `${HEAD}export class K {
      n: f32 = 0.;
      go(q: array<Cell, 2>): void { q.forEach(set); }
      static all(q: array<Cell, 2>): void { q.forEach(set); }
    }`;
    bothTake(source);
    const m = await load(source);
    const K = m.call.K as unknown as { new (): { go: Call }; all: Call };
    expect(() => new K().go([])).toThrow(new TypeError(notCallable('K.go', 'q')));
    expect(() => K.all([])).toThrow(new TypeError(notCallable('K.all', 'q')));
    m.dispose();
  });

  const forms: readonly (readonly [string, string])[] = [
    ['a choice', 'export function k(c: Cell, e: Cell): void { const d = c ?? e; d.v = 5.; }'],
    ['a returned this', 'export function k(c: Cell): void { c.self().tick(); }'],
    ['an array method', 'export function k(q: array<Cell, 2>): void { q.forEach(set); }'],
  ];
  it.each(forms)('is refused for %s', async (_, source) => {
    bothTake(HEAD + source);
    await expect(load(HEAD + source).then((m) => m.call.k!({ v: 1 }, { v: 2 }))).rejects.toThrow(
      new TypeError(notCallable('k', source.includes('k(q') ? 'q' : 'c')),
    );
  });
});

describe('a parameter that has the name of a module variable', () => {
  const G_CELL = `"use typeshade";
let G = 7.;
class Cell { v: f32 = 0.; }
export function f(x: f32): f32 { const d = new Cell(); h(d, 1); return d.v + x + G; }
`;

  it('is refused where a later write may still reach the object it named', () => {
    bothRefuse(
      `${G_CELL}function h(G: Cell, n: u32): void { if (n > 0) { G = new Cell(); } G.v = 5.; }`,
      'TS8099',
      later('G'),
    );
  });

  it('is refused where it is assigned after a write', () => {
    bothRefuse(
      `${G_CELL}function h(G: Cell, n: u32): void { G.v = 1.; G = new Cell(); }`,
      'TS8099',
      after('G'),
    );
  });
});
