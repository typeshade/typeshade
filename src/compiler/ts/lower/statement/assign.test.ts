// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const fragment = (declarations: string, body: string, result: string): string =>
  `"use typeshade"\n${declarations}\n@fragment export function fs(): vec4 { ${body} return vec4(${result}, 0., 0., 1.); }\n`;

const READONLY_CLASS = 'class S { a: f32; readonly r: f32; }';

const refusal = (target: string): string =>
  `Cannot assign to "${target}" — "r" is readonly, so only the constructor of "S" may assign it.`;

describe('a list assignment that writes a readonly field', () => {
  it('is refused as the plain assignment is, in both halves', () => {
    const body = 'let s: S = { a: 1., r: 2. }; s.r = 2.;';
    bothRefuse(fragment(READONLY_CLASS, body, 's.a'), 'TS8005', refusal('s.r'));
  });

  it('is refused with the same code and sentence', () => {
    const body = 'let s: S = { a: 1., r: 2. }; [s.r] = [5.];';
    bothRefuse(fragment(READONLY_CLASS, body, 's.a'), 'TS8005', refusal('s.r'));
  });

  it('is refused at the second place of the list', () => {
    const body = 'let s: S = { a: 1., r: 2. }; [s.a, s.r] = [5., 6.];';
    bothRefuse(fragment(READONLY_CLASS, body, 's.a'), 'TS8005', refusal('s.r'));
  });

  it('refuses a function that writes a readonly field of its parameter through a list', () => {
    const declarations = `${READONLY_CLASS}
function put(s: S): void { [s.r] = [2.]; }`;
    const body = 'let s: S = { a: 1., r: 2. }; put(s);';
    bothRefuse(fragment(declarations, body, 's.r'), 'TS8005', refusal('s.r'));
  });
});

describe('a list assignment that writes no readonly field', () => {
  it('writes a field and keeps its emit', () => {
    const body = 'let s: S = { a: 1., r: 2. }; [s.a] = [5.];';
    const { wgsl } = bothTake(fragment(READONLY_CLASS, body, 's.a + s.r')).result;
    expect(wgsl).toContain('vec4<f32>(7.0, 0.0, 0.0, 1.0)');
  });

  it('swaps two names', () => {
    const body = 'let a = 1.; let b = 2.; [a, b] = [b, a];';
    const { wgsl } = bothTake(fragment('', body, 'a')).result;
    expect(wgsl).toContain('a = _list_0;\n  b = _list_1;');
  });

  it('lets the constructor write its own readonly field', () => {
    const declarations = 'class S { readonly r: f32; constructor(x: f32) { [this.r] = [x]; } }';
    const body = 'let s = new S(3.);';
    bothTake(fragment(declarations, body, 's.r'));
  });
});
