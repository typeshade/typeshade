// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { agreesWithJavaScript, textureKernel } from '../../../testing/texture-programs.js';

const LOGS = `
interface O { v: f32; w: f32; }
class E { v: f32 = 2.; get g(): f32 { console.log(4.); return this.v; } }
interface W { e?: E; }
function ol(v: f32): f32 { console.log(v); return v; }
function wx(o: O, v: f32): f32 { o.v = o.v + v; return o.w; }
function same(o: O): O { console.log(6.); return o; }
function sum(o: O, w: f32): f32 { return o.v + w; }
function sums(a: O, b: O, w: f32): f32 { return a.v + b.w + w; }
function more(a: f32, w: f32 = ol(9.), z: f32 = 1.): f32 { return a + w * z; }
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

it('a statement whose only effect is its logs needs no temporary', () => {
  const { module } = bothTake(textureKernel('out[0] = ol(1.) + ol(2.) * ol(3.);', LOGS), {
    allowedWarnings: ['TS8070'],
  }).result;
  const { body } = module.funcs.find((f) => f.name === 'main')!;
  expect(body.filter((s) => s.s === 'let')).toHaveLength(1);
});
