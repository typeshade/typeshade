// Verifies: Rule 8.23 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake, bothHalves } from '../../../testing/both-halves.js';
import { load } from '../../../testing/growing-load.js';

const HEAD =
  '"use typeshade";\n' +
  'class In { w: f32 = 0.; }\n' +
  'class Cell { v: f32 = 0.; inner: In = new In(); tick(): void { this.v += 1.; } ' +
  'self(): Cell { return this; } get next(): f32 { this.v += 1.; return this.v; } }\n' +
  'namespace N { function set(c: Cell): void { c.v = 40.; } ' +
  'export function go(c: Cell): void { set(c); } }\n' +
  'class Meter { v: f32 = 0.; tick(): f32 { return this.v; } }\n' +
  'function set(c: Cell): void { c.v = 3.; }\n' +
  'function setIn(c: In): void { c.w = 3.; }\n' +
  'function mid(c: Cell): void { set(c); }\n';

const LOOP = 'for (let i: u32 = 0; i < p.length; i++) { p[i] = 1.; }';

const kernel = (params: string, body: string): string =>
  `${HEAD}export function k(p: array<f32>, ${params}): void { ${body} }`;

const refusal = (name: string): string =>
  `Cannot write through parameter "${name}" of a kernel function: the host's object is not ` +
  `written back after the call yet (change 0142, stage 2). Write into an array<T> parameter, ` +
  `or return a new value.`;

const textAt = (source: string, d: { readonly start?: number; readonly length?: number }): string =>
  source.slice(d.start ?? 0, (d.start ?? 0) + (d.length ?? 0)).replace(/;$/, '');

const onCpu = { allowedWarnings: ['This loop runs on the CPU', 'This function runs on the CPU'] };

describe('a kernel function that writes an object of the host (#2814)', () => {
  const struct: readonly (readonly [string, string])[] = [
    ['a field after the loop', `${LOOP} c.v = 5.;`],
    ['a field before the loop', `c.v = 5.; ${LOOP}`],
    ['a nested field', `${LOOP} c.inner.w = 5.;`],
    ['a compound assignment', `${LOOP} c.v += 5.;`],
    ['an increment', `${LOOP} c.v++;`],
    ['a second name', `${LOOP} const d = c; d.v = 1.;`],
    ['a name of a part', `${LOOP} const d = c.inner; d.w = 1.;`],
    ['a helper that writes it', `${LOOP} set(c);`],
    ['a helper of that helper', `${LOOP} mid(c);`],
    ['a helper that writes a part', `${LOOP} setIn(c.inner);`],
    ['a method that writes this', `${LOOP} c.tick();`],
    ['a method on a returned this', `${LOOP} c.self().tick();`],
    ['a second name from a choice', `${LOOP} const d = c ?? c; d.v = 1.;`],
    ['a part from a choice', `${LOOP} const d = c.inner ?? c.inner; d.w = 1.;`],
    ['a getter that writes this', `${LOOP} p[0] = c.next;`],
    ['a getter on a second name', `${LOOP} const d = c ?? c; p[0] = d.next;`],
    ['a function of a namespace', `${LOOP} N.go(c);`],
    ['a local function', `const s = (): void => { c.v = 4.; }; ${LOOP} s();`],
  ];
  it.each(struct)('refuses %s', (_, body) => {
    bothRefuse(kernel('c: Cell', body), 'TS8018', refusal('c'));
  });

  const array: readonly (readonly [string, string, string])[] = [
    ['an element', 'q: array<f32, 4>', `${LOOP} q[0] = 2.;`],
    ['fill', 'q: array<f32, 4>', `${LOOP} q.fill(2.);`],
    ['an element of a tuple', 'q: [f32, f32]', `${LOOP} q[0] = 2.;`],
    ['a fixed array of structs', 'q: array<Cell, 2>', `${LOOP} q[1].v = 2.;`],
    ['a loop name over a fixed array', 'q: array<Cell, 2>', `${LOOP} for (const e of q) e.v = 2.;`],
    ['a function handed to forEach', 'q: array<Cell, 2>', `${LOOP} q.forEach(set);`],
    [
      'a getter of a loop name',
      'q: array<Cell, 2>',
      `${LOOP} for (const e of q) { p[0] += e.next; }`,
    ],
    ['a getter of an element', 'q: array<Cell, 2>', `${LOOP} const e = q[1]; p[0] = e.next;`],
    ['a loop over a choice', 'q: array<Cell, 2>', `${LOOP} for (const e of q ?? q) e.v = 2.;`],
  ];
  it.each(array)('refuses a write of %s', (_, params, body) => {
    bothRefuse(kernel(params, body), 'TS8018', refusal('q'));
  });

  it('refuses a write inside the loop', () => {
    const source = kernel(
      'c: Cell',
      'for (let i: u32 = 0; i < p.length; i++) { p[i] = 1.; c.v += p[i]; }',
    );
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([`typeshade TS8018: ${refusal('c')}`]);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('refuses each target of a list assignment', () => {
    bothRefuse(kernel('c: Cell', `${LOOP} [c.v, c.inner.w] = [1., 2.];`), 'TS8018', [
      refusal('c'),
      refusal('c'),
    ]);
  });

  it('refuses each write of each parameter', () => {
    bothRefuse(
      kernel('c: Cell, q: array<f32, 4>', `${LOOP} c.v = 1.; q[0] = 1.; [c.v, q[1]] = [2., 3.];`),
      'TS8018',
      [refusal('c'), refusal('q'), refusal('c'), refusal('q')],
    );
  });

  const places: readonly (readonly [string, string, readonly string[]])[] = [
    [
      'a name of another scope',
      'c.v = 1.; { const c = new Cell(); c.v = 2.; p[0] = c.v; }',
      ['c.v = 1.'],
    ],
    ['a later name', 'const d = c; d.v = 1.; { const d = new Cell(); d.v = 2.; }', ['d.v = 1.']],
    ['a read of the object', 'p[0] = c.v; c.inner.w = c.v; p[1] = c.inner.w;', ['c.inner.w = c.v']],
    [
      'a method that only reads, of a class with a namesake that writes',
      'p[0] = m.tick(); m.v = 1.; c.tick();',
      ['m.v = 1.', 'c.tick()'],
    ],
    ['the index', 'let i: u32 = 0; i++; c.v++; p[i] = 1.;', ['c.v++']],
  ];
  it.each(places)('reports the writes and no more beside %s', (_, body, writes) => {
    const source = kernel('c: Cell, m: Meter', body);
    const { result } = bothHalves(source);
    expect(result.diagnostics.map((d) => textAt(source, d))).toEqual([...writes]);
    bothRefuse(
      source,
      'TS8018',
      writes.map((w) => refusal(w.startsWith('m') ? 'm' : 'c')),
    );
  });

  it('refuses fill on a fixed array of a struct', () => {
    bothRefuse(
      `${HEAD}class Row { a: array<f32, 4> = [0., 0., 0., 0.]; }
       export function k(p: array<f32>, r: Row): void { ${LOOP} r.a.fill(1.); }`,
      'TS8099',
      '"r.a.fill" writes the array it is called on, which here is a value no name holds: call it ' +
        'on an array variable by its name, or on a storage binding.',
    );
  });

  it('refuses a function that writes a local in a method that ECMAScript stops early', () => {
    bothRefuse(
      `${HEAD}export function k(p: array<f32>): void {
        let n = 0.;
        if (p.some((x) => { n += 1.; return x > 1.; })) { p[0] = n; }
      }`,
      'TS8099',
      'The function "p.some" is handed writes "n", and on a kernel function\'s array it runs for ' +
        'every element, where ECMAScript stops at the first that decides. Write "n" in a forEach ' +
        'or a for loop instead.',
    );
  });

  const some =
    `"c" is assigned another object here, and a later write may still reach the object it ` +
    `named until now. A name that names one object on one path and another object on another is ` +
    `not supported yet (change 0142, stage 2). Declare a local for the other object.`;
  it.each([
    ['an if', 'if (p[0] > 5.) { c = new Cell(); } c.v = 5.;'],
    ['an early return', 'if (p[0] > 5.) { c = new Cell(); return; } c.v = 5.;'],
    ['a loop', 'for (let i: u32 = 0; i < p.length; i++) { c = new Cell(); } c.v = 5.;'],
    ['an if, before a getter', 'if (p[0] > 5.) { c = new Cell(); } p[0] = c.next;'],
  ])('refuses the assignment in %s before a write', (_, body) => {
    bothRefuse(kernel('c: Cell', body), 'TS8099', some);
  });

  it('refuses a write in a kernel function that returns the array it makes', () => {
    bothRefuse(
      `${HEAD}export function k(n: u32, c: Cell): array<f32> {\n` +
        '  const out: array<f32> = [];\n' +
        '  for (let i: u32 = 0; i < n; i++) { out.push(1.); }\n' +
        '  c.v = 1.;\n  return out;\n}',
      'TS8018',
      refusal('c'),
    );
  });
});

describe('what a kernel function still does with an object of the host (#2814)', () => {
  const accepted: readonly (readonly [string, string, readonly number[]])[] = [
    [
      'reads it',
      'for (let i: u32 = 0; i < p.length; i++) { p[i] = c.v + c.inner.w + q[i % 4]; }',
      [13, 14],
    ],
    ['writes a copy', `let s = q.slice(); s[0] = c.v; ${LOOP} p[1] = s[0] + s[1];`, [1, 12]],
    ['assigns the name, then writes', `c = new Cell(); c.v = 9.; ${LOOP} p[1] = c.v;`, [1, 9]],
    [
      'writes a second name of another object',
      '{ const d = c; p[0] = d.v; } { const d = new Cell(); d.v = 1.; p[1] = d.v; }',
      [4, 1],
    ],
    ['holds a value in a local', `const s = c.v * 2.; p[0] = s; p[1] = s;`, [8, 8]],
  ];
  it('takes a write after an assignment in each arm, on the CPU', () => {
    const arms = 'if (q[0] > 1.) { c = new Cell(); } else { c = new Cell(); }';
    const halves = bothHalves(
      kernel('c: Cell, q: array<f32, 4>', `${LOOP} ${arms} c.v = 9.; p[0] = c.next;`),
    );
    expect(halves.compiler).toEqual([]);
    expect(halves.editor.filter((d) => !d.includes('TS8070'))).toEqual([]);
  });

  it.each(accepted)('%s', async (_, body, values) => {
    const source = kernel('c: Cell, q: array<f32, 4>', body);
    bothTake(source, onCpu);
    const m = await load(source);
    try {
      const p = new Float32Array(2);
      const c = { v: 4, inner: { w: 2 } };
      const q = new Float32Array([7, 8, 9, 10]);
      await m.call.k!(p, c, q);
      expect(Array.from(p)).toEqual([...values]);
      expect(c).toEqual({ v: 4, inner: { w: 2 } });
      expect(Array.from(q)).toEqual([7, 8, 9, 10]);
    } finally {
      m.dispose();
    }
  });

  it('runs, and writes the arrays with no size', async () => {
    const source =
      `${HEAD}export function k(p: array<f32>, cs: array<Cell>, c: Cell, q: array<f32, 4>): Cell {\n` +
      '  for (let i: u32 = 0; i < cs.length; i++) { set(cs[i]); cs[i].inner.w = c.v; p[i] = q[i]; }\n' +
      '  const d = new Cell();\n  d.v = c.v + 1.;\n  return d;\n}';
    bothTake(source);
    const m = await load(source);
    try {
      const p = new Float32Array(2);
      const cs = [
        { v: 0, inner: { w: 0 } },
        { v: 0, inner: { w: 0 } },
      ];
      const c = { v: 4, inner: { w: 0 } };
      const result = await m.call.k!(p, cs, c, new Float32Array([7, 8, 9, 10]));
      expect(Array.from(p)).toEqual([7, 8]);
      expect(cs).toEqual([
        { v: 3, inner: { w: 4 } },
        { v: 3, inner: { w: 4 } },
      ]);
      expect(c).toEqual({ v: 4, inner: { w: 0 } });
      expect(result).toEqual({ v: 5, inner: { w: 0 } });
    } finally {
      m.dispose();
    }
  });
});
