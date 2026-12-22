// Verifies: Rule 8.23 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake, bothHalves } from '../../../testing/both-halves.js';
import { load } from '../../../testing/growing-load.js';

const HEAD =
  '"use typeshade";\n' +
  'class In { w: f32 = 0.; }\n' +
  'class Cell { v: f32 = 0.; inner: In = new In(); tick(): void { this.v += 1.; } }\n' +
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
    expect(halves.editor).toContain(`typeshade TS8018: ${refusal('c')}`);
  });

  it('refuses each write of each parameter', () => {
    bothRefuse(
      kernel('c: Cell, q: array<f32, 4>', `${LOOP} c.v = 1.; q[0] = 1.; [c.v, q[1]] = [2., 3.];`),
      'TS8018',
      [refusal('c'), refusal('q'), refusal('c'), refusal('q')],
    );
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
  const accepted: readonly (readonly [string, string])[] = [
    ['reads it', 'for (let i: u32 = 0; i < p.length; i++) { p[i] = c.v + c.inner.w + q[i % 4]; }'],
    ['writes a copy', `let s = q.slice(); s[0] = c.v; ${LOOP}`],
    ['assigns the name, then writes', `c = new Cell(); c.v = 1.; ${LOOP}`],
    [
      'writes a second name of another object',
      `{ const d = c; p[0] = d.v; } { const d = new Cell(); d.v = 1.; }`,
    ],
  ];
  it.each(accepted)('%s', (_, body) => {
    bothTake(kernel('c: Cell, q: array<f32, 4>', body), onCpu);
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
