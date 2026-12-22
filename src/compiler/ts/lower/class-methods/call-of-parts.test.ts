import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import { compileModule } from '../../../../core/oracle.js';

const fragment = '@fragment export function fs(): vec4 { return vec4(go(1.), 0., 0., 1.); }';

const privateSentence = (member: string): string =>
  `"P.${member}" is private, so only the body of "P" may name it. Reach it through a public member of "P".`;

describe('a method handed as a function value meets the checks of a call to it', () => {
  it('a private method and a private static are refused as a value as they are in a call', () => {
    const halves = bothHalves(`"use typeshade";
class P {
  k: f32;
  constructor(k: f32) { this.k = k; }
  private f(v: f32): f32 { return v * this.k; }
  private static g(v: f32): f32 { return v * 2.; }
}
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2., 3.];
  const p = new P(k);
  const a = xs.map(p.f);
  const b = xs.map(P.g);
  return a[0] + b[0] + p.f(1.) + P.g(1.);
}
${fragment}`);
    const want = ['f', 'g', 'f', 'g'].map((m) => `typeshade TS8035: ${privateSentence(m)}`);
    expect(halves.compiler).toEqual(want);
    expect(halves.editor.filter((line) => line.startsWith('typeshade'))).toEqual(want);
  });

  it('an inherited static and an override of an abstract method are values and calls alike', () => {
    const { result } = bothTake(`"use typeshade";
abstract class A { abstract f(v: f32): f32; static h(v: f32): f32 { return v; } }
class B extends A { f(v: f32): f32 { return v + 1.; } }
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2., 3.];
  const b = new B();
  const a = xs.map(b.f);
  const c = xs.map(A.h);
  const d = xs.map(B.h);
  return a[0] + c[0] + d[0] + b.f(k) + A.h(k) + B.h(k);
}
${fragment}`);
    expect(compileModule(result.module).fns.fs!()).toEqual([3 + 2 + 2 + 2 + 1 + 1, 0, 0, 1]);
  });

  it('a method whose number widths come from a call is refused as a value', () => {
    const width = (shown: string): string =>
      `"${shown}" reads the width of a number parameter from the arguments of a call, and a ` +
      'function value has no call: write the type of each parameter, or hand over an arrow ' +
      'function that calls it.';
    const halves = bothHalves(`"use typeshade";
class P {
  k: f32;
  constructor(k: f32) { this.k = k; }
  scale(v) { return v * 2; }
}
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2., 3.];
  const a = xs.map(new P(k).scale);
  return a[0];
}
${fragment}`);
    const want = [`typeshade TS8035: ${width('P.scale')}`];
    expect(halves.compiler).toEqual(want);
    expect(halves.editor).toEqual(want);
  });

  it('a method that returns nothing, handed to xs.map, is refused as the function of xs.map', () => {
    const halves = bothHalves(`"use typeshade";
class P { k: f32 = 1.; set(v: f32): void { this.k = v; } }
function go(k: f32): f32 { const p = new P(); const xs: array<f32, 2> = [1., 2.]; const a = xs.map(p.set); return k; }
${fragment}`);
    const want = [
      'typeshade TS8003: The function "xs.map" is handed returns nothing, so there is no element to build: return one from it, or call "xs.forEach(…)" to run it for each element.',
    ];
    expect(halves.compiler).toEqual(want);
    expect(halves.editor).toEqual(want);
  });
});
