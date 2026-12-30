// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { agreesWithJavaScript, textureKernel } from '../../../testing/texture-programs.js';

const LOGS = `
interface O { v: f32; w: f32; }
class E { v: f32 = 2.; get g(): f32 { console.log(4.); return this.v; } }
interface W { e?: E; }
function ol(v: f32): f32 { console.log(v); return v; }
function wx(o: O, v: f32): f32 { o.v = o.v + v; return o.w; }
function same(o: O): O { console.log(6.); return o; }
function sum(o: O, w: f32): f32 { return o.v + w; }
function after(v: f32, o: O): O { return o; }
function late(v: f32, o: O, w: f32 = ol(5.)): O { return o; }
function pick(v: f32): (o: O) => O { return same; }
function sums(a: O, b: O, w: f32): f32 { return a.v + b.w + w; }
function more(a: f32, w: f32 = ol(9.), z: f32 = 1.): f32 { return a + w * z; }
function wide(a: f32, w: f32 = ol(8.)): f32 { return a - w; }
function ends(a: f32, w: f32 = ol(3.)): f32 { return a * w; }
function iu(v: f32): u32 { console.log(v); return u32(v); }
interface Q { l: array<O, 2>; }
function rep(q: Q, v: f32): u32 { q.l = [{ v: 50., w: 5. }, { v: 60., w: 6. }]; return u32(v); }
function mk(z: f32): W { if (z > 0.) { return { e: new E() }; } return {}; }`;

const agrees = (body: string): void => {
  agreesWithJavaScript(textureKernel(`const y: O = { v: 1., w: 2. }; ${body}`, LOGS));
};

describe('a call that only logs keeps its place among the calls that write', () => {
  it.each([
    ['before a write', 'out[0] = ol(1.) + wx(y, ol(7.));'],
    ['between two writes', 'out[0] = wx(y, 2.) + ol(1.) + wx(y, ol(7.));'],
    ['in the arguments of a builtin', 'out[0] = max(ol(1.), wx(y, ol(7.)));'],
    ['in a condition', 'if (ol(1.) < wx(y, ol(7.))) { out[0] = 5.; }'],
    ['before a choice that writes', 'out[0] = ol(1.) + (y.v > 0. ? wx(y, ol(2.)) : ol(3.));'],
    ['in the arm of a choice', 'out[0] = (y.v > 3. ? ol(1.) : ol(2.)) + wx(y, ol(3.));'],
    ['behind &&', 'out[0] = (y.v > 0. && ol(1.) > 0. ? 2. : 1.) + wx(y, ol(3.));'],
  ])('%s', (_, body) => {
    agrees(body);
  });
});

describe('a call that logs and gives an object back is not lost', () => {
  it.each([
    ['one', 'out[0] = sum(same(y), wx(y, 7.));'],
    ['one inside another', 'out[0] = sum(same(same(y)), wx(y, 7.));'],
    ['two', 'out[0] = sums(same(y), same(y), wx(y, 7.));'],
    ['in a statement of its own', 'sum(same(y), wx(y, ol(7.)));'],
    ['one behind an argument that logs', 'out[0] = sum(after(ol(2.), same(y)), wx(y, 7.));'],
    [
      'one behind an argument that writes the object',
      'out[0] = sum(after(wx(y, ol(2.)), same(y)), wx(y, 7.));',
    ],
    [
      'three, each behind an argument that logs',
      'out[0] = sum(after(ol(2.), after(ol(3.), same(y))), wx(y, 7.));',
    ],
    [
      'one whose index logs behind an argument that logs',
      'const os: array<O, 2> = [{ v: 1., w: 2. }, { v: 3., w: 4. }]; out[0] = sum(after(ol(2.), os[iu(1.)]), wx(os[1], 7.));',
    ],
    [
      'one of a function value that a call with an effect gives',
      'out[0] = sum(pick(ol(2.))(y), wx(y, 7.));',
    ],
    [
      'one of a function value in a list, at an index that logs',
      'const fs: array<(o: O) => O, 2> = [same, same]; out[0] = sum(fs[iu(1.)](y), wx(y, 7.));',
    ],
    [
      'one of a function value behind an argument that logs',
      'out[0] = sum(after(ol(3.), pick(ol(2.))(y)), wx(y, 7.));',
    ],
    ['one with a default that logs', 'out[0] = sum(late(ol(2.), y), wx(y, 7.));'],
    [
      'one at an index that logs behind an argument that logs',
      'const os: array<O, 2> = [{ v: 1., w: 2. }, { v: 3., w: 4. }]; out[0] = sum(after(ol(2.), same(os[iu(1.)])), wx(os[1], 7.));',
    ],
  ])('%s', (_, body) => {
    agrees(body);
  });
});

describe('a getter that only logs', () => {
  it.each([
    ['does not run for an absent object', 'const w = mk(-1.); out[0] = w.e?.g ?? 5.;'],
    ['runs once for an object', 'const w = mk(1.); out[0] = w.e?.g ?? 5.;'],
    [
      'does not run before a comparison with undefined',
      'const w = mk(-1.); const r = w.e?.g; out[0] = r === undefined ? 1. : 2.;',
    ],
    ['does not run beside a write', 'const w = mk(-1.); out[0] = (w.e?.g ?? 5.) + wx(y, 2.);'],
  ])('%s', (_, body) => {
    agrees(body);
  });
});

describe('a default that only logs', () => {
  const ABSENT = 'let k: f32 | undefined = undefined; if (y.v > 5.) { k = 1.; }';
  it.each([
    ['runs after a later argument', `${ABSENT} out[0] = more(ol(1.), k, ol(2.));`],
    ['runs last when no later argument is given', 'out[0] = more(ol(1.));'],
  ])('%s', (_, body) => {
    agrees(body);
  });
});

describe('an index that only logs', () => {
  const LIST = 'const l: array<O, 2> = [{ v: 1., w: 2. }, { v: 2., w: 3. }];';
  const [ONE, TWO] = ['l[iu(0.)]', 'l[iu(1.)]'];
  it.each([
    ['runs in the arm that is chosen', `out[0] = sum(y.v > 0. ? ${ONE} : ${TWO}, wx(y, 7.));`],
    ['runs in no arm that is not chosen', `out[0] = sum(y.v > 3. ? ${ONE} : y, wx(y, ol(7.)));`],
    [
      'finds the object that a later argument writes',
      `out[0] = sum(y.v > 0. ? ${ONE} : ${TWO}, wx(l[0], 7.));`,
    ],
    [
      'runs in the arms of a choice inside a choice',
      `out[0] = sum(y.v > 0. ? (y.w > 5. ? ${ONE} : ${TWO}) : ${ONE}, wx(l[1], ol(7.)));`,
    ],
    [
      'runs in no arm, and the inner condition runs only for its arm',
      `out[0] = sum(ol(1.) > 0. ? (ol(2.) > 5. ? l[0] : l[1]) : y, wx(y, ol(7.)));`,
    ],
    [
      'gives the list that it replaces as it was',
      `const q: Q = { l: [{ v: 1., w: 1. }, { v: 2., w: 2. }] };
       out[0] = sum(y.v > 0. ? q.l[rep(q, 1.)] : y, 1.); out[1] = q.l[0].v;`,
    ],
    [
      'runs beside a write in another operand',
      `out[0] = sum(y.v > 0. ? ${ONE} : ${TWO}, 7.) + wx(y, 7.);`,
    ],
  ])('%s', (_, body) => {
    agrees(`${LIST} ${body}`);
  });
});

describe('a condition that only logs', () => {
  const ABSENT = 'let k: f32 | undefined = undefined; if (y.v > 5.) { k = 1.; }';
  it.each([
    [
      'of an else if tests an absent object',
      'const w = mk(-1.); if (ol(1.) > 5.) { out[0] = 1.; } else if (w.e?.g === undefined) { out[0] = 2.; }',
    ],
    [
      'of an else if takes a default last',
      `${ABSENT} if (y.v > 5.) { out[0] = 1.; } else if (more(ol(1.), k, ol(2.)) > 1.) { out[0] = 2.; }`,
    ],
    [
      'of a loop takes a default last on each pass',
      `${ABSENT} let i = 0.; while (i < more(ol(0.), k, ol(0.25))) { i += 1.; } out[0] = i;`,
    ],
  ])('%s', (_, body) => {
    agrees(body);
  });
});

it('a getter that logs and takes a derivative is refused under ?., as one that writes is', () => {
  const { compiler, editor } = bothHalves(
    `"use typeshade";
declare const n: storage<array<f32>>;
class E { v: f32 = 1.; get g(): f32 { console.log(1.); let c = this.v; for (let i = 0; i < i32(n[1]); i++) { c += 1.; } return dpdx(c); } }
interface W { e?: E; }
function mk(z: f32): W { if (z > 0.) { return { e: new E() }; } return {}; }
@fragment export function fs(q: location<0, vec2>): location<0, vec4> { const w = mk(q.x); return vec4(w.e?.g ?? 0.); }`,
  );
  expect(compiler).toEqual([
    expect.stringMatching(/^typeshade TS8052: dpdx\(\) is reached behind a \?\. /),
  ]);
  expect(editor).toEqual(compiler);
});

describe('a call of one of two functions that only log', () => {
  const HELD = 'const held: (a: f32, b?: f32) => f32 = y.v > 5. ? wide : ends;';
  it.each([
    ['runs the one that is held', `${HELD} out[0] = held(ol(1.), ol(2.)) + wx(y, ol(7.));`],
    ['takes its default last', `${HELD} out[0] = held(ol(1.)) + wx(y, ol(7.));`],
    ['runs in an argument of itself', `${HELD} out[0] = held(ol(1.), held(ol(2.), wx(y, 3.)));`],
  ])('%s', (_, body) => {
    agrees(body);
  });
});

it('a @pure host function is called only in the arm that is chosen', () => {
  const { result } = bothTake(`"use typeshade";
@pure declare function h(x: f32): f32;
declare const out: storage<array<f32>>;
interface O { v: f32; }
function wx(o: O, v: f32): f32 { o.v = o.v + v; return v; }
function sum(o: O, w: f32): f32 { return o.v + w; }
@compute([1]) export function main(): void {
  const y: O = { v: out[1] };
  const l: array<O, 2> = [{ v: 1. }, { v: 2. }];
  out[0] = sum(y.v > 0. ? l[u32(h(0.))] : l[u32(h(1.))], wx(y, 7.));
}`);
  const text = emitModuleAt(result.module!, 'O0');
  const [first, second] = ['h(0.0)', 'h(1.0)'].map((call) => text.indexOf(call));
  const branch = text.lastIndexOf('if (', first);
  expect(branch).toBeGreaterThan(text.indexOf('fn main'));
  expect(text.slice(first, second)).toContain('} else {');
});

it('a statement whose only effect is its logs needs no temporary', () => {
  const { module } = bothTake(textureKernel('out[0] = ol(1.) + ol(2.) * ol(3.);', LOGS), {
    allowedWarnings: ['TS8070'],
  }).result;
  const { body } = module.funcs.find((f) => f.name === 'main')!;
  expect(body.filter((s) => s.s === 'let')).toHaveLength(1);
});
