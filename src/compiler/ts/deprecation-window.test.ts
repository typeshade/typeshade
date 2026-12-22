// Verifies: Rule 13.10 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { TS_CODES } from './codes.js';
import { checkDocuments } from '../../language-service/check.js';

const SRC = `"use typeshade";
const K = 5;
let calls = 0;
class P {
  n = 0;
  static S = 3;
}
export function f(xs: array<f32, 4>): f32 {
  let i = 0;
  const n = 2 + 3;
  let x = 5.;
  let y: f32 = 7;
  const p = new P();
  calls += 1;
  return xs[i32(i)] + K + f32(n) + x + y + p.n + P.S;
}`;

describe('the deprecation option with no window open', () => {
  it('reports no warning on a program, with the option and without it', () => {
    expect(compile(SRC).diagnostics).toEqual([]);
    expect(compile(SRC, { deprecations: true }).diagnostics).toEqual([]);
  });

  it('moves no emitted byte', () => {
    const on = compile(SRC, { deprecations: true });
    const off = compile(SRC);
    expect(on.wgsl).toBeDefined();
    expect(on.wgsl).toBe(off.wgsl);
    expect(on.glsl).toEqual(off.glsl);
    expect(on.module).toEqual(off.module);
  });

  it('reports nothing through the language service check either', () => {
    const uri = '/app/deprecations.shade.ts';
    const docs = [{ path: uri, uri, text: SRC }];
    expect(checkDocuments(docs).diagnostics).toEqual([]);
    expect(checkDocuments(docs, { deprecations: true }).diagnostics).toEqual([]);
  });

  it('has no code for the retired warning', () => {
    expect(Object.values(TS_CODES)).not.toContain('TS8053');
    expect(Object.keys(TS_CODES)).not.toContain('INT_LITERAL_DEPRECATION');
  });
});
