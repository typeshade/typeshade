import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
declare const k: uniform<f32>;
declare const t: texture_2d<f32>;
declare const s: sampler;
function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 2.; }
function fbm(x: f32): f32 { let r = 0.; let a = x;
  for (let i = 0; i < 3; i++) { r += textureSample(t, s, vec2(a)).x; a = a * 2.; } return r; }
function gone(x: f32): f32 { if (x > 9.) { discard; } return dpdx(x); }
`;

const sourceOf = (
  body: string,
): string => `${HEAD}@fragment export function fs(q: location<0, vec2>): vec4 {
  const f = k > 0. ? plus : twice; ${body} }`;

const entryOf = (body: string): string => {
  const { wgsl } = bothTake(sourceOf(body)).result;
  return wgsl!.slice(wgsl!.indexOf('@fragment'));
};

const isAheadOfChoice = (entry: string, call: string): void => {
  const before = entry.slice(0, entry.indexOf(call));
  expect(before).not.toBe(entry);
  expect(before).toMatch(/\n +let _\w+ = (select\(0\.0, )*$/);
  expect(before).not.toContain('if ((q.y > 0.3))');
};

describe('an argument of a held call in an arm of a ?: (Rule 8.5)', () => {
  it.each([
    ['one call', 'q.y > 0.3 ? f(fbm(q.x)) : 1.'],
    ['a nested call', 'q.y > 0.3 ? f(f(fbm(q.x))) : 1.'],
    ['a ?: in the arm', 'q.y > 0.3 ? (q.y > 0.3 ? f(fbm(q.x)) : 2.) : 1.'],
  ])('samples ahead of the conditional for %s', (_name, value) => {
    isAheadOfChoice(entryOf(`return vec4(${value});`), 'fbm(q.x)');
  });

  it('samples ahead of it inside a loop and a branch', () => {
    const entry = entryOf(`let r = 0.; if (k > 2.) { for (let i = 0; i < 3; i++) {
      r += q.y > 0.3 ? f(fbm(q.x + f32(i))) : 1.; } } return vec4(r);`);
    isAheadOfChoice(entry, 'fbm(');
  });

  it('keeps an argument that discards in the arm', () => {
    const entry = entryOf('return vec4(q.y > 0.3 ? f(gone(q.x)) : 1.);');
    expect(entry.indexOf('if ((q.y > 0.3))')).toBeLessThan(entry.indexOf('gone_grad('));
    expect(entry.indexOf('dpdx(')).toBeLessThan(entry.indexOf('if ((q.y > 0.3))'));
  });

  it('runs an argument that writes only in the arm that is taken', () => {
    const source = `"use typeshade";
let n: f32 = 0.;
function step1(x: f32): f32 { n += 1.; return x; }
function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 2.; }
export function f(x: f32, y: f32): f32 {
  n = 0.; const g = x > 0. ? plus : twice; const r = y > 0. ? g(step1(x)) : 7.; return r * 10. + n; }
`;
    for (const args of [
      [3, 1],
      [3, -1],
      [-3, 1],
    ])
      takesAsTypeScript(source, 'f', args, typescriptValue(source, 'f', args));
  });

  it('samples ahead of a ?: that picks an object', () => {
    const { wgsl } = bothTake(`${HEAD}class P { v: f32 = 0.; }
function p1(x: f32): P { const p = new P(); p.v = x; return p; }
function p2(x: f32): P { const p = new P(); p.v = x * 2.; return p; }
@fragment export function fs(q: location<0, vec2>): vec4 {
  const f = k > 0. ? p1 : p2; const z = new P();
  const r = q.y > 0.3 ? f(fbm(q.x)) : z; return vec4(r.v); }`).result;
    isAheadOfChoice(wgsl!.slice(wgsl!.indexOf('@fragment')), 'fbm(q.x)');
  });

  it.each([
    ['&&', 'q.y > 0.3 && f(fbm(q.x)) > 0.5'],
    ['||', 'q.y > 0.3 || f(fbm(q.x)) > 0.5'],
  ])('refuses a sample of a loop on the right of %s, as without the held call', (_name, test) => {
    for (const written of [test, test.replace('f(fbm(q.x))', 'fbm(q.x)')]) {
      const { compiler, editor } = bothHalves(sourceOf(`return vec4(${written} ? 1. : 0.);`));
      expect(compiler).toHaveLength(1);
      expect(editor).toEqual(compiler);
      expect(compiler[0]).toContain('TS8052');
      expect(compiler[0]).toContain('on the right of an && or || whose left side reads "q"');
    }
  });

  const compute = (body: string): string => `"use typeshade";
declare const k: uniform<f32>;
declare const o: storage<array<f32>, "read_write">;
let w: workgroup<f32>;
let n: f32 = 0.;
function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 2.; }
function count(): f32 { n += 1.; return n; }
function meet(x: f32): f32 { workgroupBarrier(); return x; }
@compute([4]) export function main(id: builtin<"local_invocation_id">): void {
  const f = k > 0. ? plus : twice; ${body} }`;

  it('loads the shared value and adds over the subgroup for all invocations', () => {
    for (const argument of ['workgroupUniformLoad(w)', 'subgroupAdd(1.)']) {
      const source = compute(`o[id.x] = id.x > 1 ? f(${argument}) : 1.;`);
      const { wgsl } = bothTake(source).result;
      expect(wgsl!).toMatch(
        /let _arg = (workgroupUniformLoad\(|select\(0\.0, subgroupAdd\()[^;]*;/,
      );
      expect(wgsl!.indexOf(argument.split('(')[0]!)).toBeLessThan(wgsl!.indexOf('switch f.tag'));
    }
  });

  it.each(['declare', '@pure declare'])('keeps a host function in its arm: %s', (declared) => {
    const source = sourceOf('return vec4(q.y > 0.3 ? f(fbm(q.x)) + probe(1.) : 1.);');
    const { compiler, editor } = bothHalves(
      source.replace('function plus', `${declared} function probe(x: f32): f32;\nfunction plus`),
    );
    expect(editor).toEqual(compiler);
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('TS8052');
    expect(compiler[0]).toContain('in an arm of a ?: whose condition reads "q"');
  });

  it('names the ?: around a barrier that it keeps, and one beside it', () => {
    const beside = `o[id.x] = id.x > 1 ? f(plus(1.)) : 1.;
      if (k > 2.) { o[1] = id.x > 1 ? count() + subgroupAdd(1.) : 1.; }`;
    for (const body of ['o[id.x] = id.x > 1 ? f(meet(1.)) : 1.;', beside]) {
      const { compiler, editor } = bothHalves(compute(body));
      expect(compiler).toHaveLength(1);
      expect(editor).toEqual(compiler);
      expect(compiler[0]).toContain('TS8052');
      expect(compiler[0]).toContain('in an arm of a ?: whose condition reads "id"');
    }
  });
});
