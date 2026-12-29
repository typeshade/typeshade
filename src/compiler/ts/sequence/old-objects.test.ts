import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
class R { v: f32 = 3.; k: array<f32, 2> = [1., 2.]; get inc(): f32 { this.v += 1.; return this.v; } }
class Q { r: R; constructor() { this.r = new R(); } }
interface S { v: f32; }
let ga: array<f32, 2> = [1., 2.];
let gs: array<S, 2> = [{ v: 1. }, { v: 2. }];
function get(): array<f32, 2> { return ga; }
function rep(i: i32): i32 { ga = [31., 41.]; return i; }
function write(i: i32): i32 { ga[1] = 50.; return i; }
function both(i: i32): i32 { ga[1] = 60.; ga = [32., 42.]; return i; }
function reps(i: i32): i32 { gs = [{ v: 5. }, { v: 6. }]; return i; }
function op(i: f32): Q | undefined { return i > 0. ? new Q() : undefined; }
`;
const program = (body: string): string =>
  `${HEAD}export function t(x: f32): f32 { ga = [1., 2.]; ${body} }\n`;

const agrees = (body: string, want: number, x = 1): void => {
  expect(typescriptValue(program(body), 't', [x])).toBe(want);
  takesAsTypeScript(program(body), 't', [x], want);
};

describe('an element at an index that replaces the list', () => {
  it.each([
    ['is read from the list from before', 'return ga[rep(1)] + ga[1] * 10.;', 412],
    ['beside a read on its left', 'return ga[0] + ga[rep(1)];', 3],
    ['twice', 'return ga[rep(1)] + ga[rep(0)] * 10.;', 312],
    ['of a list that a call gives back', 'return get()[rep(1)];', 2],
    ['of a list of objects', 'return gs[reps(1)].v + gs[1].v * 10.;', 62],
    [
      'in a loop',
      'let r = 0.; for (let q = 0; q < 3; q++) { if (q === 1) { continue; } r += ga[rep(1)]; } return r;',
      43,
    ],
    [
      'of a local list',
      'let la: array<f32, 2> = [1., 2.]; const h = (): i32 => { la = [5., 6.]; return 1; }; return la[h()] + la[1] * 10.;',
      62,
    ],
  ] as const)('%s', (_, body, want) => {
    agrees(body, want);
  });

  it('reads what the index writes into the list', () => {
    agrees('return ga[write(1)];', 50);
    agrees('return get()[write(1)];', 50);
  });

  it.each([
    'return ga[i32(f32(both(1)))];',
    'const gb: array<i32, 2> = [0, 1]; return ga[gb[both(1)]];',
  ])('is refused where the index does both: %s', (body) => {
    bothRefuse(
      program(body),
      'TS8099',
      '"both(1)" may write into "ga" and also put another list in its place, and "ga[…]" reads the ' +
        'list from before, with what was written into it. That is not supported yet. Let the call ' +
        'only write into the list, and put the new list in place in a statement after this one, if ' +
        'this one does not read the new list.',
    );
  });
});

describe('an array method whose value replaces the list', () => {
  it.each([
    ['fill', 'ga.fill(f32(rep(7))); return ga[0] + ga[1] * 10.;', 441],
    ['fill, with a write', 'ga.fill(f32(write(7))); return ga[0] + ga[1] * 10.;', 77],
    ['includes', 'return ga.includes(f32(rep(2))) ? 1. : 2.;', 1],
    ['indexOf', 'return f32(ga.indexOf(f32(rep(2))));', 1],
  ] as const)('%s works on the list from before', (_, body, want) => {
    agrees(body, want);
  });
});

describe('a for...of whose body replaces the list', () => {
  it.each([
    [
      'through a call',
      'let r = 0.; for (const v of ga) { r = r * 10. + v; rep(1); } return r;',
      12,
    ],
    [
      'through a function value',
      'let a: array<f32, 2> = [1., 2.]; let s = 0.; const g = (): void => { a = [7., 8.]; }; const h = g; for (const v of a) { s += v; h(); } return s;',
      3,
    ],
    [
      'on one path and writes an element on one that leaves',
      'let r = 0.; for (const v of ga) { if (v > 1.) { ga[0] = 5.; return ga[0] + v + r * 100.; } r += v; rep(1); } return r;',
      107,
    ],
    [
      'and reads the variable',
      'let r = 0.; for (const v of ga) { r = r * 10. + v + ga[0]; rep(1); } return r;',
      53,
    ],
  ] as const)('walks the list from before %s', (_, body, want) => {
    agrees(body, want);
  });

  it('sees what the body writes into the list', () => {
    agrees('let r = 0.; for (const v of ga) { r = r * 10. + v; write(1); } return r;', 60);
  });

  it.each([
    [
      'at a break',
      'let r = 0.; for (const s of gs) { if (s.v > 1.) { r = s.v; reps(1); break; } } return r + gs[0].v * 10.;',
      52,
    ],
    [
      'at a return',
      'for (const s of gs) { if (s.v > 1.) { const r = s.v; reps(1); return r; } } return 0.;',
      2,
    ],
    [
      'after a continue',
      'let r = 0.; for (const s of gs) { if (s.v < 2.) { continue; } r = s.v; reps(1); break; } return r;',
      2,
    ],
    [
      'after a condition',
      'let r = 0.; for (const s of gs) { if (s.v > 1.) { if (x > 0.) { r = s.v; reps(1); } break; } } return r;',
      2,
    ],
    [
      'after it wrote an element',
      'let r = 0.; for (const v of ga) { r += v; if (v < 1.5) { both(1); break; } } return r + ga[0];',
      33,
    ],
  ] as const)('is taken where the loop leaves %s', (_, body, want) => {
    agrees(`gs = [{ v: 1. }, { v: 2. }]; ${body}`, want);
  });

  it.each([
    ['on each turn', 'for (const s of gs) { r = r * 10. + s.v; reps(1); }', 12],
    ['before the object is read', 'for (const s of gs) { reps(1); r = r * 10. + s.v; }', 12],
    [
      'before a second name is read',
      'for (const s of gs) { const p = s; reps(1); r = p.v; break; }',
      1,
    ],
    [
      'and the variable is read beside the object',
      'for (const s of gs) { reps(1); r = r * 10. + s.v + gs[1].v; }',
      78,
    ],
  ] as const)('walks the objects from before where it is replaced %s', (_, body, want) => {
    agrees(`gs = [{ v: 1. }, { v: 2. }]; let r = 0.; ${body} return r;`, want);
  });

  const NESTED = `"use typeshade";
interface E { w: f32; }
interface P { v: f32; es: array<E, 2>; }
let ps: array<P, 2> = [{ v: 1., es: [{ w: 1. }, { w: 2. }] }, { v: 2., es: [{ w: 3. }, { w: 4. }] }];
function reset(): void { ps = [{ v: 7., es: [{ w: 7. }, { w: 7. }] }, { v: 8., es: [{ w: 8. }, { w: 8. }] }]; }
export function t(x: f32): f32 { let r = 0.; `;

  it.each([
    [
      'at an index that is held',
      'let i = 0; if (x > 2.) { i = 1; } for (const e of ps[i].es) { r = r * 10. + e.w; reset(); }',
      34,
    ],
    [
      'of the object of an outer loop',
      'for (const p of ps) { for (const e of p.es) { r = r * 10. + e.w; reset(); } }',
      1234,
    ],
    [
      'of the object of an outer loop that may replace it',
      'for (const p of ps) { for (const e of p.es) { r = r * 10. + e.w; if (r > 100.) { reset(); } } }',
      1234,
    ],
  ] as const)('walks a list inside an object, %s', (_, body, want) => {
    const source = `${NESTED}${body} return r; }\n`;
    expect(typescriptValue(source, 't', [3])).toBe(want);
    takesAsTypeScript(source, 't', [3], want);
  });

  it.each([
    ['a value', 'both(1)', 'ga', 'let r = 0.; for (const v of ga) { r += v; both(1); } return r;'],
    [
      'an object',
      'reps(1)',
      'gs',
      'let r = 0.; for (const s of gs) { s.v += 1.; r += s.v; reps(1); } return r;',
    ],
    [
      'an object that is read late',
      'reps(1)',
      'gs',
      'let r = 0.; for (const s of gs) { s.v += 1.; reps(1); r = s.v; break; } return r;',
    ],
    [
      'a function value',
      'h()',
      'a',
      'let a: array<f32, 2> = [1., 2.]; let r = 0.; const g = (): void => { a[0] = 4.; a = [7., 8.]; }; const h = g; for (const v of a) { r += v; h(); } return r;',
    ],
  ] as const)('is refused where the body also writes, for %s', (_, call, list, body) => {
    bothRefuse(
      program(body),
      'TS8099',
      `"${call}" replaces "${list}", which this loop walks, and the body also writes into it. ` +
        'TypeScript walks the list from before, with what was written into it. That is not ' +
        'supported yet. Let the call only write into the list, and put the new list in place ' +
        'after the loop, if the loop does not read the new list.',
    );
  });

  it('gives the value that is refused by the rewrite that the sentences name', () => {
    agrees('const r = ga[write(1)]; rep(1); return r + ga[1] * 100.;', 4150);
    agrees(
      'let r = 0.; for (const v of ga) { r = r * 100. + v; write(1); } rep(1); return r + ga[1] * 1000.;',
      41150,
    );
  });
});

describe('the object behind ?.', () => {
  const HELD =
    'let r: R | undefined = x > 0. ? new R() : undefined; const f = (): i32 => { if (r !== undefined) { r.k[1] = 50.; } return 1; };';

  it('is the object, not a copy from before the index', () => {
    agrees(`${HELD} return r?.k[f()] ?? 7.;`, 50);
    agrees(`${HELD} return r?.k[f()] ?? 7.;`, 7, 0);
    agrees(`${HELD} return (r?.k[f()] ?? 7.) + (r?.k[1] ?? 1.) * 10.;`, 550);
  });

  it('takes the write of a getter behind a longer chain', () => {
    agrees(
      'const q = op(x); let s = q?.r.inc ?? 9.; s += (q?.r.inc ?? 1.) * 10. + (q?.r.v ?? 2.) * 100.; return s;',
      554,
    );
  });
});

describe('an array method whose callback replaces the list', () => {
  const rep = 'const rep = (v: f32): f32 => { ga = [31., 41.]; return v; };';
  const local = 'let la: array<f32, 2> = [1., 2.]; let r = 0.;';
  it.each([
    ['forEach', 'let r = 0.; ga.forEach((v) => { rep(1); r += v; }); return r + ga[0];', 34],
    [
      'forEach, in its last turn',
      'let r = 0.; ga.forEach((v) => { r += v; rep(1); }); return r;',
      3,
    ],
    [
      'forEach, on a local',
      `${local} la.forEach((v) => { la = [31., 41.]; r += v; }); return r + la[0];`,
      34,
    ],
    [
      'forEach, and writes the new list',
      `${local} la.forEach((v) => { la = [31., 41.]; la[1] = 7.; r += v; }); return r + la[1];`,
      10,
    ],
    [
      'forEach, in a nested walk',
      'let r = 0.; ga.forEach((v) => { ga.forEach((w) => { rep(1); r += w; }); r += v; }); return r;',
      78,
    ],
    ['reduce', `${rep} return ga.reduce((s, v) => s + rep(v), 0.);`, 3],
    ['reduce with no start', `${rep} return ga.reduce((s, v) => s + rep(v));`, 3],
    [
      'map',
      `${rep} const m = ga.map((v) => rep(v)); return m[0] + m[1] * 10. + ga[0] * 100.;`,
      3121,
    ],
    ['map with a name', `${rep} return ga.map(rep)[1];`, 2],
    ['some', `${rep} return ga.some((v) => rep(v) > 20.) ? 1. : 2.;`, 2],
    ['every', `${rep} return ga.every((v) => rep(v) < 20.) ? 1. : 2.;`, 1],
    ['findIndex', `${rep} return f32(ga.findIndex((v) => rep(v) === 2.));`, 1],
    ['findLastIndex', `${rep} return f32(ga.findLastIndex((v) => rep(v) === 1.));`, 0],
    ['a second name', `${rep} const q = ga; return q.map((v) => rep(v))[1];`, 2],
  ] as const)('%s walks the list from before', (_, body, want) => {
    agrees(body, want);
  });

  it('sees what the callback writes into the list', () => {
    agrees('let r = 0.; ga.forEach((v) => { write(1); r += v; }); return r;', 51);
  });

  it('copies nothing where the callback replaces nothing', () => {
    const body = 'let r = 0.; ga.forEach((v) => { write(1); r += v; }); return r;';
    expect(bothHalves(program(body)).result.wgsl).not.toContain('_seq');
  });

  it('is refused where the callback does both', () => {
    bothRefuse(
      program('let r = 0.; ga.forEach((v) => { both(1); r += v; }); return r;'),
      'TS8099',
      'The function that "ga.forEach" runs may put another list in the place of the one that it ' +
        'walks, and it also writes into that list. TypeScript walks the list from before, with ' +
        'what was written into it. That is not supported yet. Let the call only write into the ' +
        'list, and put the new list in place after the call, if the function does not read the ' +
        'new list.',
    );
  });
});
