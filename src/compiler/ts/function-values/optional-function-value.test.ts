// Verifies: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const program = (declarations: string): string => `"use typeshade";
type F2 = (a: f32, b: f32) => f32;
function f(a: f32): f32 { return a + 1.; }
function h(a: f32, b: f32): f32 { return a * b; }
interface O { g: F2 | undefined }
${declarations}
export function t(k: f32): f32 {
  const d: F2 = (x: f32, y: f32) => 0.;
  const found = pf() !== undefined;
  const v = pf() ?? d;
  return v(k, 2.) + (found ? 100. : 0.);
}`;

describe('a function of fewer parameters where an optional of a function type is wanted', () => {
  it.each([
    ['function pf(): F2 | undefined { return f; }', 104],
    ['function pf(): F2 | null { return f; }', 104],
    ['function pf(): F2 | null | undefined { return f; }', 104],
    ['const pf = (): F2 | undefined => f;', 104],
    ['function pf(): F2 | undefined { return (a: f32) => a + 3.; }', 106],
    ['function pf(): F2 | undefined { return (a) => { return a + 3.; }; }', 106],
    ['function pf(): F2 | undefined { return () => 7.; }', 107],
    ['function pf(): F2 | undefined { return 1. > 0. ? f : undefined; }', 104],
    ['function pf(): F2 | undefined { return 1. > 0. ? f : h; }', 104],
    ['function pf(): F2 | undefined { const s: F2 | undefined = 1. > 0. ? f : h; return s; }', 104],
    ['function pf(): F2 | undefined { let v: F2 | undefined; v = f; return v; }', 104],
    ['function pf(): F2 | undefined { const o: O = { g: f }; return o.g; }', 104],
    ['function pf(): F2 | undefined { const o: O = { g: undefined }; o.g = f; return o.g; }', 104],
    [
      'function u(v: F2 | undefined): F2 | undefined { return v; }\nfunction pf(): F2 | undefined { return u(f); }',
      104,
    ],
    [
      'class C { static s(a: f32): f32 { return a + 1.; } }\nfunction pf(): F2 | undefined { return C.s; }',
      104,
    ],
    [
      'namespace N { export function g(a: f32): f32 { return a + 1.; } }\nfunction pf(): F2 | undefined { return N.g; }',
      104,
    ],
  ])('is there, and runs: %s', (declarations, want) => {
    const { result } = takesAsTypeScript(program(declarations), 't', [3], want);
    expect(result.wgsl).not.toMatch(/_opt_fn_f32_f32_f32_\(0u\)/);
  });
});
