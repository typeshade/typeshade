// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import type { Stmt } from '../../../core/ir/nodes.js';
import { compileTsSource } from '../source-file.js';

const source = (body: string): string => `"use typeshade";
interface S { n: i32 }
let g: i32 = 3;
let h: i32 = 3;
function bump(): void { if (g < 9) { g += 1; } }
function level(): i32 { return g; }
function bumpTwice(): void { bump(); bump(); }
class C {
  n: i32;
  constructor(n: i32) { this.n = n; }
  add(): void { this.n += 1; }
}
export function t(k: i32): i32 {
  const o: S = { n: k };
  const c = new C(k);
  let m = k;
  let xs: array<i32, 3> = [1, 2, 3];
  let sum = 0;
  ${body}
  return sum + o.n + c.n + m + xs[0];
}`;

const counts = (body: string): boolean => {
  const written = source(body);
  bothTake(written);
  const f = compileTsSource(written, { fileName: 'a.shade.ts' }).funcs.find((g) => g.name === 't')!;
  const loop = f.body.find((s): s is Stmt & { s: 'for' } => s.s === 'for')!;
  return loop.counted !== undefined;
};

describe('a loop whose bound a call in its body writes', () => {
  it.each([
    'for (let i = 0; i < m; i++) { if (m < 9) { m += 1; } sum += i; }',
    'for (let i = 0; i < m; i++) { const f = (): void => { if (m < 9) { m += 1; } }; f(); sum += i; }',
    'for (let i = 0; i < o.n; i++) { const f = (): void => { if (o.n < 9) { o.n += 1; } }; f(); sum += i; }',
    'for (let i = 0; i < g; i++) { bump(); sum += i; }',
    'for (let i = 0; i < g; i++) { bumpTwice(); sum += i; }',
    'for (let i = 0; i < level(); i++) { bump(); sum += i; }',
    'const f = (): i32 => { if (m < 9) { m += 1; } return m; }; for (let i = 0; i < f(); i++) { sum += i; }',
    'for (let i = 0; i < c.n; i++) { if (c.n < 9) { c.add(); } sum += i; }',
  ])('is not counted: %s', (body) => {
    expect(counts(body)).toBe(false);
  });

  it.each([
    'for (let i = 0; i < m; i++) { const f = (): void => { sum += m; }; f(); }',
    'for (let i = 0; i < k; i++) { const f = (): void => { m += 1; }; f(); }',
    'for (let i = 0; i < h; i++) { bump(); }',
    'const f = (): i32 => m; for (let i = 0; i < f(); i++) { sum += i; }',
    'for (let i = 0; i < xs.length; i++) { const f = (): void => { xs[i] = 2; }; f(); }',
  ])('stays counted where the call leaves the bound: %s', (body) => {
    expect(counts(body)).toBe(true);
  });

  it('stays counted where a parameter has the name of the variable that the call writes', () => {
    const { funcs } = compileTsSource(
      `"use typeshade";
let g: u32 = 0;
function inc(): void { g += 1; }
export function t(g: u32): u32 {
  let s: u32 = 0;
  for (let i: u32 = 0; i < g; i++) { inc(); s += 1; }
  return s;
}`,
      { fileName: 'a.shade.ts' },
    );
    const loop = funcs.find((f) => f.name === 't')!.body.find((s) => s.s === 'for');
    expect((loop as Stmt & { s: 'for' }).counted).toBeDefined();
  });
});
