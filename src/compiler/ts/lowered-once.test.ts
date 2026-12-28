// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';
import { differencesFromTypeScript, runsOf, valuesOf } from '../../testing/lowered-once/agree.js';
import { generated, programOf } from '../../testing/lowered-once/programs.js';

const ONCE: readonly string[] = [
  'ls[h() ?? 0].v.x = 7.;',
  'ls[h() ?? 0].v.x += 7.;',
  'ls[h() ?? 0].v[1] = 7.;',
  'ls[h() ?? 0].v[1] *= 7.;',
  'ls[h() ?? 0].v = vec2(7., 7.);',
  'ls[h() ?? 0].v.x++;',
  'ls[h() ?? 0].v.xy = vec2(1., 2.);',
  'ls[h() ?? 0].q.k[1]--;',
  'ls[h() ?? 0].o ??= 4.;',
  'const z = ls[h() ?? 0].v.x; r = z;',
  'const z = ls[h() ?? 0].v[1]; r = z;',
  'xs[h() ?? 0] = 7.;',
  'xs[h() ?? 0]++;',
  'ls[h() ?? 0].bump();',
  'ls[h() ?? 0].hit(2.);',
  'const z = ls[h() ?? 0].bump(); r = z;',
  'const z = ls[h() ?? 0].add(1.); r = z;',
  'ls[h() ?? 0].g = 3.;',
  'const z = ls[h() ?? 0].g; r = z;',
  'const z = ls[h() ?? 0].m; r = z;',
  'const p = ls[h() ?? 0]; r = p.v.x;',
  'const { v } = ls[h() ?? 0]; r = v.x;',
  'r = rd(ls[h() ?? 0]);',
  'r = wr(ls[h() ?? 0]);',
  'if (ls[h() ?? 0].v.x > 0.) { r = 1.; }',
  'r = on ? ls[h() ?? 0].v.x : 0.;',
  'if (on && ls[h() ?? 0].v.x > 0.) { r = 1.; }',
  '[xs[h() ?? 0], xs[1]] = [3., 4.];',
  'r = op()?.v.x ?? 1.;',
  'r = op()?.q.w ?? 2.;',
  'r = f32(op()?.q.k.length ?? 7);',
  'r = op()?.q.k[1] ?? 1.;',
  'rows[c()].ps[0].o ??= 1.;',
  'ls[b() ? 1 : 0].o ??= 1.;',
];

const COUNTED: readonly (readonly [string, number])[] = [
  ['const o: Pair = { b: f32(c()), a: f32(c()) }; r = o.a * 2. + o.b;', 2],
  ['const o = (p: Pair): Pair => p; r = ls[i32(o({ b: 1., a: f32(c()) }).b)].bump();', 1],
  ['const o: Pair = { b: ls[h() ?? 0].v.x, a: n }; r = o.a * 2. + o.b;', 1],
  ['let t: i32 | undefined = 1; r = f32(t ?? (h() ?? 1));', 0],
  ['ls[u() ?? c()].v.x = 7.;', 2],
  ['ls[u() ?? (h() ?? 1)].q.k[h() ?? 1]--;', 3],
  ['rows[h() ?? 0].ps[u() ?? 1].v.x += 1.;', 2],
  ['for (let i = 0; i < 3; i++) { ls[h() ?? 0].v.x += 1.; }', 3],
  ['if (!on && ls[h() ?? 0].v.x > 0.) { r = 1.; }', 0],
  ['r = on ? 1. : ls[h() ?? 0].v.x;', 0],
  ['r = (e() ?? 1.) + (w() ?? ls[h() ?? 0].v.x);', 3],
];

const ORDERED: readonly string[] = [
  '{ const p = rows[c()].ps[h() ?? 1]; r += p.v.x; }',
  '{ const p = rows[u() ?? c()].ps[h() ?? 1]; r += p.v.x; }',
  'rows[b() ? (h() ?? 1) : 0].ps[u() ?? 1].v.xy = vec2(1., 1.);',
  'xs[u() ?? 1] = add(n, xs[h() ?? 0]);',
];

describe('a call in an index of a receiver runs as often as TypeScript runs it (Rule 7.9, #2896)', () => {
  it('runs once in each form', () => {
    const runs = runsOf(ONCE);
    expect(ONCE.filter((_, i) => runs[i] !== 1)).toEqual([]);
    expect(differencesFromTypeScript(ONCE)).toEqual([]);
  });

  it('runs once for each time that TypeScript reaches it', () => {
    expect(runsOf(COUNTED.map(([body]) => body))).toEqual(COUNTED.map(([, runs]) => runs));
    expect(differencesFromTypeScript(COUNTED.map(([body]) => body))).toEqual([]);
  });

  it('runs once in a compound write of several components', () => {
    const bodies = ['ls[h() ?? 0].v.yx += vec2(1., 2.);', 'h(); ls[0].v = vec2(3., 3.);'];
    expect(runsOf(bodies)).toEqual([1, 1]);
    const [written, expected] = valuesOf(bodies);
    expect(written).toBe(expected!);
  });

  it('keeps the order of the calls of two indexes', () => {
    expect(differencesFromTypeScript(ORDERED)).toEqual([]);
  });

  for (let part = 0; part < 8; part++)
    it(`gives the values and the counts of TypeScript in 40 generated programs, part ${String(part + 1)}`, () => {
      expect(differencesFromTypeScript(generated(2896 + part, 40))).toEqual([]);
    });

  it('runs the argument of a held function value in the arm that is taken, in its place', () => {
    expect(
      differencesFromTypeScript([
        'const k = b() ? one : two; r = k(one(1.) + (w() ?? 2.));',
        'const k = on ? into : from; r = k(ls[ns[c()]], dflt(f32(h() ?? 1)));',
        'const k = on ? into : from; let i = 0; const go = (): f32 | undefined => { i = 1; return 4.; }; r = k(ls[i], go() ?? 1.);',
        'const k = on ? from : into; let i = 0; const go = (): f32 | undefined => { i = 1; return 4.; }; r = k(ls[i], go() ?? 1.);',
        'const k = on ? times : plus; r = k(-3, e() ?? 1.) + k(1 + 2, e() ?? 1.);',
        'const add2 = (x: f32, y: f32): f32 => x - y; const k = on ? add : add2; r = k(n, e() ?? 1.);',
      ]),
    ).toEqual([]);
  });

  it('refuses a spread of a list and of an object, which would run the call for each part', () => {
    bothRefuse(
      programOf(['const t: array<f32, 3> = [...ls[h() ?? 0].q.k, 1.]; r = t[2];']),
      'TS8013',
      '"...ls[h() ?? 0].q.k" spreads a list into a list, which a shader array does not do: write its elements, ls[h() ?? 0].q.k[0], ls[h() ?? 0].q.k[1].',
    );
    bothRefuse(programOf(['const q: Q = { ...ls[h() ?? 0].q }; r = q.w;']), 'TS8099', [
      '"..." reads its value once per field, so it takes a name or a field of one; this would run again for every field. Bind it to a const first.',
      '"ls[h() ?? 0].q" already has a name, and this statement gives it a second place. One object under two names is not supported yet (change 0142, stage 3). Build a new object for the second place.',
    ]);
  });

  it('writes "??=" into the captured array, and runs the index once in each body and loop step', () => {
    expect(
      differencesFromTypeScript([
        'const k = () => ls[c()].o ??= 1.; k();',
        'const k = () => { ls[c()].o ??= 1.; }; k();',
        'const k = () => { ls[1].o ??= 1.; }; k();',
        'for (let i = 0; i < 2; ls[c()].o ??= 1., i++) { if (b()) { continue; } r += 1.; }',
        'for (let i = 0; i < 2; ls[idx(i, 1)].o ??= 1., i++) { if (i === 0) { continue; } r += 1.; }',
        'for (let i = 0; i < 2; r += e() ?? 1., i++) { if (b()) { continue; } r += 1.; }',
      ]),
    ).toEqual([]);
  });

  it('refuses a compound write through a getter and a setter, which would run the call twice', () => {
    bothRefuse(
      programOf(['ls[h() ?? 0].g += 3.;']),
      'TS8035',
      '"ls[h() ?? 0].g" reads through the getter and writes through the setter, so "ls[h() ?? 0]" would run twice. Bind it to a let first.',
    );
  });
});
