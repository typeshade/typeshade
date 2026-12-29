import { describe, expect, it } from 'bun:test';
import { alphaDifference } from './alpha.js';
import { tokensOf } from './outputs.js';

const differs = (before: string, after: string): string | undefined =>
  alphaDifference(tokensOf(before, 'wgsl'), after, 'wgsl');

const before = `
fn helper(a: f32) -> f32 { return a; }
fn f(k: f32) -> f32 { return helper(k); }
`;

describe('the comparison of two emitted texts', () => {
  it('takes a one-to-one renaming', () => {
    const after = before.replaceAll('helper', 'other').replace(/\bk\b/g, 'helper');
    expect(differs(before, after)).toBeUndefined();
  });

  it('reports a local that hides a function its own function calls', () => {
    const after = before.replace(/\bk\b/g, 'helper');
    expect(differs(before, after)).toBeDefined();
  });

  it('reports a changed swizzle', () => {
    const text = 'fn f(v: vec2f) -> f32 { return v.x; }';
    expect(differs(text, text.replace('.x', '.y'))).toBeDefined();
  });

  it('reports a member of a struct read as another member', () => {
    const text = 'struct S { lo: f32, hi: f32, }\nfn f(s: S) -> f32 { return s.lo; }';
    expect(differs(text, text.replace('s.lo', 's.hi'))).toBeDefined();
  });
});
