// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compile } from './compile.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const USE = '"use typeshade";\n';

const ISSUE_2197 = `${USE}
export function bare(k: i32): i32 {
  let w: i32 = 0;
  w += -1;
  return w + (k & 4);
}
export function conditional(c: bool, k: i32): i32 {
  let w: i32 = 0;
  w += c ? 1 : -1;
  return w + (k & (c ? 128 : 4));
}
export function declared(c: bool, k: i32): i32 {
  const step: i32 = c ? 1 : -1;
  const mask: i32 = c ? 128 : 4;
  return step + (k & mask);
}
`;

describe('integer-written arms of a conditional take the type of the peer (Rule 5.1)', () => {
  it('both halves take the three functions of issue 2197', () => {
    bothTake(ISSUE_2197);
  });

  it('emits select with i32 arms in WGSL', () => {
    const wgsl = compile(ISSUE_2197, { fileName: 'a.shade.ts' }).wgsl!;
    expect(wgsl).toContain('select(-1, 1, c)');
    expect(wgsl).toContain('select(4, 128, c)');
    expect(wgsl).not.toMatch(/select\([-\d]+\.\d/);
  });

  it('emits integer arms in GLSL', () => {
    const glsl = compile(ISSUE_2197, { fileName: 'a.shade.ts' }).glsl;
    expect(glsl).toBeDefined();
    expect(glsl!.library).toContain('w += (c ? 1 : -1);');
    expect(glsl!.library).toContain('(k & (c ? 128 : 4))');
  });

  it('takes an arm beside a typed operand of +', () => {
    bothTake(`${USE}
export function f(c: bool, k: i32): i32 {
  return k + (c ? 1 : 2);
}`);
  });

  it('takes u32 from a u32 peer and a compound assignment', () => {
    bothTake(`${USE}
export function f(c: bool, k: u32): u32 {
  let w: u32 = k;
  w += c ? 1 : 2;
  return w & (c ? 8 : 4);
}`);
  });

  it('takes an arm on the right of a bitwise or shift compound assignment', () => {
    bothTake(`${USE}
export function f(c: bool, k: i32): i32 {
  let w: i32 = k;
  w &= c ? 1 : 2;
  w |= c ? 4 : 8;
  w <<= c ? 1 : 2;
  w >>= c ? 1 : 2;
  return w;
}`);
  });

  it('takes the arms of nested conditionals and a select call', () => {
    bothTake(`${USE}
export function f(c: bool, d: bool, k: i32): i32 {
  return k + (c ? (d ? 1 : 2) : 3) + k * select(1, 2, c);
}`);
  });

  it('still refuses an arm that does not fit the peer', () => {
    const halves = bothRefuse(
      `${USE}
export function f(c: bool, k: u32): u32 {
  return k + (c ? -1 : 2);
}`,
      'TS8003',
      'Type mismatch: cannot + u32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
    expect(halves.compiler).toHaveLength(1);
  });

  it('keeps an f32 peer as f32', () => {
    bothTake(`${USE}
export function f(c: bool, x: f32): f32 {
  return x + (c ? 1 : 2);
}`);
  });
});
